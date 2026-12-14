// The account check and the sequential Bing worker have independent outcomes.
const stamp = t => Date.parse(t) || 0;
const raw = 'https://raw.githubusercontent.com/SHTFTV/markett-ca/search-worker-state/search-worker-state.json';
export async function readGoogleMonitor(fetcher=fetch) {
  try {
    const r = await fetcher(raw,{cache:'no-store', signal:AbortSignal.timeout(7000)});
    if (!r.ok) throw Error();
    return (await r.json()).googleMonitor ?? {status:'waiting'};
  } catch {return {status:'unavailable'};}
}
export function googleStatus(monitor, now=Date.now()) {
  const s = monitor?.snapshot;
  const valid = !!stamp(s?.checkedAt) && stamp(s.checkedAt) <= now+60000 &&
    Array.isArray(s?.sites) && Number.isInteger(s.counts?.totalProperties);
  const fresh = valid && now-stamp(s.checkedAt) <= 86400000 && ['ok','partial'].includes(monitor.status);
  return {status:!valid && ['ok','partial'].includes(monitor?.status)?'unavailable':
      valid && !fresh && monitor.status!=='blocked'?'stale':monitor?.status || 'waiting',
    reason:monitor?.reason ?? null, attemptedAt:monitor?.attemptedAt ?? null,
    checkedAt:valid?s.checkedAt:null, fresh, counts:valid?s.counts:null, changes:valid?s.changes:null, temporary:!!monitor?.temporary};
}

export function coverage(site, hosts=[]) {
  if (!site) return null;
  const readable = site.properties.filter(p=>p.readable);
  const match = readable.filter(p=>p.property === 'sc-domain:'+site.domain ||
    hosts.some(h=>p.property === 'https://'+h+'/'));
  // A readable folder, HTTP or alternate hostname is not proof for the HTTPS root.
  const status = match.length ? 'verified' : readable.length ? 'hostname-mismatch'
    : site.properties.length ? 'unverified' : site.otherPrefixes ? 'prefix-only' : 'not-listed';
  const measured = match.filter(p=>p.sitemap && !p.error);
  const issues = ['errors','warnings','pending','processing unknown','processed','none submitted'];
  const current = issues.find(k=>measured.some(p=>p.sitemap.status===k));
  const failures = match.filter(p=>p.error);
  const maps = failures.length ? (current ? current+' · partial check' : 'check unavailable') : current || 'unchecked';
  const reason = {
    verified:'Google reports read access for a matching domain or production HTTPS root.',
    'hostname-mismatch':'Read access exists for a different host or protocol.',
    unverified:'Google listed this root without read access.',
    'prefix-only':'Only narrower URL prefixes are listed for this host.',
    'not-listed':'No matching property appeared in this Google account.'
  }[status];
  return {status, maps, reason, match, verified:match.length>0, failures:failures.length};
}

export function withGoogleMonitor(view, monitor, now=Date.now()) {
  const info = googleStatus(monitor, now);
  const result = {...view, googleMonitor:info};
  if (!info.fresh) return result;
  const byDomain = new Map(monitor.snapshot.sites.map(s=>[s.domain,s]));
  function apply(row) {
    const prev = row.gsc || {};
    if (stamp(prev.ownershipCheckedAt || prev.checkedAt)>stamp(info.checkedAt)) return row;
    const hosts = row.vercelProductionBinding?.productionHosts || [];
    const site = byDomain.get(row.domain);
    const c = coverage(site, hosts);
    if (!c) return row;
    const needsCheck = c.verified && c.maps !== 'processed';
    const label = {verified:'Readable','hostname-mismatch':'Check hostname',unverified:'Access needed',
      'prefix-only':'Prefix only','not-listed':'Not listed'}[c.status];
    const current = {status:c.maps, checkedAt:info.checkedAt,
      records:c.match.map(p=>({property:p.property, ...p.sitemap, error:p.error ?? null}))};
    const keepCurrent = stamp(prev.sitemapCurrent?.checkedAt)>stamp(info.checkedAt);
    const gsc = {...prev, property:c.match[0]?.property ?? null, status:c.status, propertyVerified:c.verified,
      checkedAt:info.checkedAt, ownershipCheckedAt:info.checkedAt, ownershipSource:'Google Search Console API',
      evidenceUrl:'https://search.google.com/search-console', historicalSitemap:prev.sitemapCurrent ?? prev.historicalSitemap ?? prev.sitemap,
      sitemapCurrent:keepCurrent?prev.sitemapCurrent:current,
      searchStatus:{color:!c.verified || needsCheck?'yellow':'green', label, reason:c.reason,
        nextAction:!c.verified?'Check the property and account access in Search Console.':needsCheck?
          'Review the sitemap report in Search Console.':'Continue scheduled checks.',
        lastCheckAt:info.checkedAt, retry:'Next scheduled account read', launchBlocking:false}};
    return {...row,gsc};
  }
  result.rows = view.rows.map(apply);
  result.migrationBacklog = (view.migrationBacklog||[]).map(apply);
  const verified = rows => rows.filter(r=>r.gsc?.propertyVerified===true).length;
  const gscVerified = verified(result.rows);
  const totals = {gscVerified,gscPending:result.rows.length-gscVerified,
    gscHostMismatch:result.rows.filter(r=>r.gsc?.status==='hostname-mismatch').length};
  const counts = {...info.counts,uniqueVerifiedDomains:info.counts.readableDomains,
    verifiedProperties:info.counts.readableProperties};
  const actualAccount = {checkedAt:info.checkedAt,source:'Google Search Console API',counts};
  result.search = {...view.search,...totals,actualAccount,ownershipVerified:gscVerified};
  if(view.countDefinitions?.search) result.countDefinitions = {...view.countDefinitions,search:{
    ...view.countDefinitions.search,actualAccount,freshGoogleAccountCount:counts.totalProperties}};
  if(view.productionScope) result.productionScope = {...view.productionScope,
    googleCheckedAt:info.checkedAt, searchCounts:{...view.productionScope.searchCounts,...totals},
    attachedSearchCounts:{...view.productionScope.attachedSearchCounts,
      gscVerified:verified([...result.rows,...result.migrationBacklog].filter(r=>r.vercelProductionBinding))}};
  return result;
}
