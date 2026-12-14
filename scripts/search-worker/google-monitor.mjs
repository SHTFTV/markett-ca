// Read Google once per run. Only project known public root properties into the
// public checkpoint. Never save Google responses, OAuth data or sitemap paths.
const base = 'https://www.googleapis.com/webmasters/v3/sites';
const permissions = new Set(['siteOwner', 'siteFullUser', 'siteRestrictedUser']);
const hold = domain => domain === 'treatments.tv' || domain.endsWith('.treatments.tv');
const date = ms => new Date(ms).toISOString();
const integer = n => typeof n === 'number' ? Number.isSafeInteger(n) && n >= 0
  : typeof n === 'string' && /^\d+$/.test(n) && Number.isSafeInteger(Number(n));

async function request(fetcher, url, options, limit) {
  try {
    const r = await fetcher(url, {...options, redirect: 'error', signal: AbortSignal.timeout(limit)});
    if (!r.ok) return {error: 'http-' + r.status};
    const data = await r.json();
    return data && typeof data === 'object' && !Array.isArray(data) && !data.error
      ? {data} : {error: 'invalid-response'};
  } catch { return {error: 'request-failed'}; }
}

async function authorize(env, fetcher) {
  const {GOOGLE_CLIENT_ID: client_id, GOOGLE_CLIENT_SECRET: client_secret,
    GOOGLE_REFRESH_TOKEN: refresh_token, GOOGLE_ACCESS_TOKEN: temporary} = env;
  if (client_id && client_secret && refresh_token) {
    const result = await request(fetcher, 'https://oauth2.googleapis.com/token', {
      method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({grant_type:'refresh_token', client_id, client_secret, refresh_token})
    }, 12000);
    const token = result.data?.access_token;
    return typeof token === 'string' && token ? {token} : {error:'oauth-'+(result.error || 'invalid-response')};
  }
  return temporary ? {token:temporary, temporary:true} : {error:'credentials-missing'};
}

function describe(row) {
  const property = row?.siteUrl;
  if (typeof property !== 'string' || !property || typeof row.permissionLevel !== 'string') throw Error();
  const readable = permissions.has(row.permissionLevel);
  const domainProperty = property.startsWith('sc-domain:');
  if (!domainProperty && !/^https?:\/\//i.test(property)) return {property, readable, platform:true};
  const u = new URL(domainProperty ? 'https://' + property.slice(10) : property);
  if (u.username || u.password || u.search || u.hash || !u.hostname || (domainProperty && u.pathname !== '/')) throw Error();
  const domain = u.hostname.replace(/^www\./, '');
  const publicRoot = property === 'sc-domain:' + domain ||
    (u.pathname === '/' && !u.port && u.href === property);
  return {property, domain, readable, publicRoot, held:hold(domain)};
}

function summarize(data, checkedAt) {
  const maps = data.sitemap ?? [];
  if (!Array.isArray(maps) || maps.some(m=>!m || typeof m.path !== 'string')) return null;
  let processed = 0, pending = 0, failures = 0, warnings = 0;
  for (const m of maps) {
    if (integer(m.warnings) && Number(m.warnings)>0) warnings++;
    if (integer(m.errors) && Number(m.errors)>0) failures++;
    else if (m.isPending === true) pending++;
    else if (m.isPending === false && integer(m.errors) && Number(m.errors) === 0 &&
      Number.isFinite(Date.parse(m.lastDownloaded))) processed++;
  }
  const status = !maps.length ? 'none submitted' : failures ? 'errors' : pending ? 'pending'
    : processed !== maps.length ? 'processing unknown' : warnings ? 'warnings' : 'processed';
  return {checkedAt, status, total:maps.length, processed, pending, failures, warnings};
}

export async function googlePass({env=process.env, fetcher=fetch, previous, domains,
  clock=Date.now, budget=85000, parallel=4}) {
  const start = clock();
  const attemptedAt = date(start);
  const blocked = reason => ({attemptedAt, status:'blocked', reason,
    snapshot:previous?.snapshot ?? null});
  const auth = await authorize(env, fetcher);
  if (auth.error) return blocked(auth.error);
  const headers = {Authorization:'Bearer ' + auth.token};
  const inventory = await request(fetcher, base, {headers}, 15000);
  if (inventory.error) return blocked('sites-' + inventory.error);
  const rows = inventory.data.siteEntry;
  // A missing list or unexpectedly empty account must not erase a portfolio.
  if (!Array.isArray(rows) || !rows.length) return blocked('empty-inventory');
  let entries;
  try { entries = rows.map(describe); } catch { return blocked('invalid-inventory'); }
  if (new Set(entries.map(x=>x.property)).size !== entries.length) return blocked('invalid-inventory');
  const known = new Set(domains);
  const sites = [...known].filter(d=>!hold(d)).sort().map(domain=>({domain, properties:[], otherPrefixes:0}));
  const siteMap = new Map(sites.map(s=>[s.domain,s]));
  const last = new Map((previous?.snapshot?.sites || []).flatMap(s=>s.properties.map(p=>[p.property,p])));
  const checkedAt = date(clock());
  const accessible = entries.filter(e=>e.readable);
  const web = entries.filter(e=>e.domain);
  const due = web.filter(e=>e.readable && !e.held);
  const counts = {
    totalProperties:entries.length, readableProperties:accessible.length,
    uniqueDomains:new Set(web.map(e=>e.domain)).size,
    readableDomains:new Set(web.filter(e=>e.readable).map(e=>e.domain)).size,
    heldProperties:web.filter(e=>e.held).length, platformProperties:entries.length-web.length,
    sitemapEligible:due.length, sitemapRead:0, sitemapFailures:0, sitemapDeferred:0,
    withSitemapErrors:0, withWarnings:0, pending:0, noSitemap:0, processed:0,
    aggregateOnly:0
  };
  for (const e of entries) {
    const site = siteMap.get(e.domain);
    if (!site || !e.publicRoot) {
      counts.aggregateOnly++;
      if (site) site.otherPrefixes++;
      continue;
    }
    e.row = {property:e.property, readable:e.readable, sitemap:null};
    site.properties.push(e.row);
  }
  // Rotate the start when a provider quota or time limit interrupted a pass.
  due.sort((a,b)=>a.property.localeCompare(b.property));
  const offset = (previous?.snapshot?.nextOffset || 0) % (due.length || 1);
  let n = 0, stop = null;
  async function consume() {
    while (n < due.length && !stop && clock()-start < budget) {
      const e = due[(offset+n++) % due.length];
      const res = await request(fetcher, base + '/' + encodeURIComponent(e.property) + '/sitemaps', {headers}, 8500);
      const summary = res.data ? summarize(res.data, date(clock())) : null;
      if (!summary) {
        counts.sitemapFailures++;
        if (['http-429','http-401'].includes(res.error)) stop = res.error;
        if (e.row) e.row.error = res.error || 'invalid-response';
        continue;
      }
      if (e.row) e.row.sitemap = summary;
      counts.sitemapRead++;
      if (summary.failures) counts.withSitemapErrors++;
      if (summary.warnings) counts.withWarnings++;
      if (summary.pending) counts.pending++;
      if (summary.total === 0) counts.noSitemap++;
      if (summary.processed > 0) counts.processed++;
    }
  }
  await Promise.all(Array.from({length:parallel}, consume));
  counts.sitemapDeferred = due.length - n;
  for (const site of sites) for (const row of site.properties) {
    if (row.readable && !row.sitemap) {
      row.error ??= 'deferred';
      row.sitemap = last.get(row.property)?.sitemap ?? null;
    }
  }
  const partial = counts.sitemapDeferred || counts.sitemapFailures;
  const prior = previous?.snapshot;
  const priorSites = new Map((prior?.sites || []).map(s=>[s.domain,s]));
  const changes = prior ? {
    since:prior.checkedAt, propertyDelta:counts.totalProperties-prior.counts.totalProperties,
    readableDelta:counts.readableProperties-prior.counts.readableProperties,
    gained:0, lost:0
  } : null;
  if (changes) for (const site of sites) {
    const old = priorSites.get(site.domain);
    if (!old) continue;
    const has = (s,key)=>s.properties.some(p=>p.property===key && p.readable);
    for (const p of site.properties) if (p.readable && !has(old,p.property)) changes.gained++;
    for (const p of old.properties) if (p.readable && !has(site,p.property)) changes.lost++;
  }
  return {status:partial?'partial':'ok', attemptedAt, temporary:!!auth.temporary,
    reason:stop || (counts.sitemapDeferred?'time-limit':partial?'sitemap-read-failed':null),
    snapshot:{checkedAt, counts, changes, sites, nextOffset:due.length?(offset+n)%due.length:0}};
}

// Reuse the account read for the sequential worker. Never broaden onboarding.
export function jobObservation(monitor, domain, fallback) {
  if (!['ok','partial'].includes(monitor?.status)) return fallback('Google monitor: '+(monitor?.reason || 'unavailable'));
  const site = monitor.snapshot.sites.find(s=>s.domain===domain);
  if (!site) return fallback('Outside public search inventory');
  const best = site.properties.find(p=>p.readable && p.property === 'sc-domain:'+domain)
    ?? site.properties.find(p=>p.readable && p.property.startsWith('https://'))
    ?? site.properties.find(p=>p.readable) ?? site.properties[0];
  if (!best) return fallback(site.otherPrefixes?'Only narrower prefixes are listed':'No root property listed');
  return {status:'checked', property:best.property, propertyVerified:best.readable,
    checkedAt:monitor.snapshot.checkedAt, sitemapSummary:best.error?null:best.sitemap,
    sitemapError:best.error ?? null};
}
