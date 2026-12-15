// Live post pulse: checks each site's real public output right now.
// No cached snapshots, no heartbeats counted as posts. A post counts only if the site itself
// publishes a dated item (receipt, feed item or article JSON-LD) on its own domain.

const UA = 'MarkEtt-PostPulse/1.0 (+https://markett-ca.vercel.app/pulse)';
const TIMEOUT_MS = 6000;

const decode = s => String(s ?? '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

const bare = h => String(h || '').toLowerCase().replace(/^www\./, '');

export function sameSite(value, base, domain) {
  try {
    const u = new URL(value, base);
    return u.protocol === 'https:' && bare(u.hostname) === bare(domain) ? u.href : null;
  } catch { return null; }
}

async function get(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': UA, 'Accept': '*/*', 'Cache-Control': 'no-cache' },
  });
  const text = res.ok ? (await res.text()).slice(0, 1_500_000) : '';
  return { status: res.status, url: res.url || url, text };
}

const validDate = (d, now) => { const t = Date.parse(d); return Number.isFinite(t) && t <= now + 5 * 60_000 ? t : null; };

export function fromReceipts(json, domain, now) {
  const events = Array.isArray(json?.events) ? json.events : [];
  const live = [], failed = [];
  for (const e of events) {
    if (e?.testOnly) continue;
    if (e?.status === 'done') {
      const t = validDate(e.publishedAt ?? e.verifiedAt, now);
      const url = e.url && sameSite(e.url, 'https://' + domain + '/', domain);
      if (t && url) live.push({ at: t, url, title: decode(e.title), how: 'site publication receipt', trigger: e.authoringMode === 'manual-editorial' || ['manual','workflow_dispatch'].includes(e.runTrigger) ? 'Manual' : e.nativeScheduledGenerationVerified === true && e.verifiedAt && e.runUrl ? 'Scheduled and verified' : 'Trigger unverified' });
    } else if (e?.status === 'failed') {
      const t = validDate(e.checkedAt ?? e.at, now);
      if (t) failed.push({ at: t, title: decode(e.title), runUrl: e.runUrl ?? null });
    }
  }
  return { live, failed };
}

export function fromFeed(xml, base, domain, now) {
  const out = [];
  for (const m of String(xml).matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const s = m[2];
    const tag = k => new RegExp('<' + k + '\\b[^>]*>([\\s\\S]*?)</' + k + '>', 'i').exec(s)?.[1];
    const href = /<link\b[^>]*href=["']([^"']+)["']/i.exec(s)?.[1];
    const url = sameSite(decode(tag('link') ?? href), base, domain);
    const t = validDate(decode(tag('pubDate') ?? tag('published') ?? tag('updated') ?? tag('dc:date')), now);
    if (url && t) out.push({ at: t, url, title: decode(tag('title')), how: 'site RSS/Atom feed' });
  }
  return out;
}

export function fromPage(html, base, domain, now) {
  const out = [];
  for (const m of String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const visit = x => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) return x.forEach(visit);
        const types = [x['@type']].flat();
        if (types.some(t => /^(NewsArticle|BlogPosting|Article|Report)$/.test(t)) && x.datePublished) {
          const url = sameSite(x.url ?? x.mainEntityOfPage?.['@id'] ?? x.mainEntityOfPage ?? base, base, domain);
          const t = validDate(x.datePublished, now);
          if (url && t) out.push({ at: t, url, title: decode(x.headline ?? x.name), how: 'article date on the site' });
        }
        Object.values(x).forEach(visit);
      };
      visit(JSON.parse(m[1]));
    } catch { /* ignore broken JSON-LD */ }
  }
  return out;
}

export function lightFor(ageMinutes, everyMinutes, reachable) {
  if (!reachable) return 'red';
  if (ageMinutes == null) return 'grey';
  if (ageMinutes <= everyMinutes) return 'green';
  if (ageMinutes <= everyMinutes * 2) return 'yellow';
  return 'red';
}

export async function checkSite(site, { now = Date.now(), defaultEvery = 1440 } = {}) {
  const domain = site.domain;
  const every = Number(site.everyMinutes) || defaultEvery;
  const home = 'https://' + domain + '/';
  const result = {
    domain, everyMinutes: every, target: site.target ?? null, value: site.value ?? null,
    checkedAt: new Date(now).toISOString(), up: false, httpStatus: null,
    lastPost: null, postsLast24h: 0, failuresLast24h: 0, lastFailure: null, problems: [],
  };
  const stock = (async () => {
    const path = {'weddings.io':'editorial-stock.json','painters.tv':'editorial-stock.json','videographers.io':'publishing-status.json','eyespyr.com':'api/journal/status'}[domain];
    if (!path) return null;
    try {
      const response = await get((domain === 'eyespyr.com' ? 'https://www.eyespyr.com/' : home) + path);
      if (response.status !== 200) return null;
      const data = JSON.parse(response.text);
      if (domain === 'eyespyr.com') {
        if (!Number.isSafeInteger(data.queued) || data.queued < 0 || !Number.isSafeInteger(data.scheduled) || data.scheduled - data.released !== data.queued) return null;
        return { count:data.queued, scheduled:true, checkedAt:new Date(now).toISOString(), low:data.queued <= 7 };
      }
      if (data.site !== domain) return null;
      const reserve = domain === 'videographers.io';
      const count = reserve ? data.remainingReserveGuides : data.ready;
      const checked = validDate(reserve ? data.updatedAt : data.checkedAt, now);
      if (!Number.isSafeInteger(count) || count < 0 || !checked) return null;
      return { count, reserve, checkedAt:new Date(checked).toISOString(), low:count <= 7 };
    } catch { return null; }
  })();
  let items = [];
  if (domain === 'talc.tv') {
    try {
      const response = await get(home+'api/talc/published');
      if (response.status === 200) for (const post of JSON.parse(response.text).articles) {
        const at = validDate(post.publishedAt, now);
        if (at && /^[a-z0-9-]+$/.test(post.slug) && post.title && post.image) {
          items.push({ at, url:home+'journal/'+post.slug+'/', title:decode(post.title), how:'TALC publication record' });
        }
      }
    } catch { result.problems.push('TALC publication records unavailable'); }
  }
  // 1. Is the site up?
  let homeHtml = '';
  try {
    const r = await get(home);
    result.httpStatus = r.status;
    result.up = r.status >= 200 && r.status < 400;
    homeHtml = r.text;
    if (!result.up) result.problems.push('Homepage returned HTTP ' + r.status);
    if (/domain.{0,30}(for sale|parked)|buy this domain/i.test(homeHtml)) { result.up = false; result.problems.push('Domain looks parked / for sale'); }
    items.push(...fromPage(homeHtml, r.url, domain, now));
  } catch (e) {
    result.problems.push('Site unreachable (' + (e?.name === 'TimeoutError' ? 'timed out' : 'connection failed') + ')');
  }
  // 2. Publication receipts (most exact: also reports failures)
  for (const path of [site.receipts, '/publication-results.json'].filter(Boolean)) {
    try {
      const r = await get(new URL(path, home).href);
      if (r.status !== 200) continue;
      const { live, failed } = fromReceipts(JSON.parse(r.text), domain, now);
      items.push(...live);
      result.failuresLast24h = failed.filter(f => now - f.at <= 86_400_000).length;
      const lf = failed.sort((a, b) => b.at - a.at)[0];
      if (lf) result.lastFailure = { at: new Date(lf.at).toISOString(), title: lf.title, runUrl: lf.runUrl };
      break;
    } catch { /* not JSON or not published */ }
  }
  // 3. Feeds: declared, advertised by the homepage, then common paths
  const advertised = [...homeHtml.matchAll(/<link\b[^>]*>/gi)]
    .filter(m => /application\/(rss|atom)\+xml/i.test(m[0]))
    .map(m => /href=["']([^"']+)/i.exec(m[0])?.[1]).filter(Boolean);
  const feeds = [...new Set([...(site.feeds ?? []), ...advertised, '/rss.xml', '/feed.xml', '/feed/'])].slice(0, 5);
  let feedFound = false;
  for (const f of feeds) {
    const url = sameSite(f, home, domain);
    if (!url) continue;
    try {
      const r = await get(url);
      if (r.status !== 200) continue;
      const found = fromFeed(r.text, r.url, domain, now);
      if (found.length) { items.push(...found); feedFound = true; break; }
    } catch { /* try next */ }
  }
  // Pick the newest real post
  const seen = new Map();
  for (const it of items) if (!seen.has(it.url) || seen.get(it.url).at < it.at) seen.set(it.url, it);
  const posts = [...seen.values()].sort((a, b) => b.at - a.at);
  result.postsLast24h = posts.filter(p => now - p.at <= 86_400_000).length;
  if (posts[0]) {
    const p = posts[0];
    result.lastPost = { at: new Date(p.at).toISOString(), url: p.url, title: p.title || p.url, how: p.how, trigger: p.trigger || 'Trigger unverified' };
  } else if (result.up) {
    result.problems.push(feedFound ? 'Feed has no dated posts' : 'No dated posts found (no receipts, feed or article dates)');
  }
  result.stock = await stock;
  if (result.stock?.low) result.problems.push('Low inventory: '+result.stock.count+' left. Refill to 30.');
  result.ageMinutes = result.lastPost ? Math.max(0, Math.round((now - Date.parse(result.lastPost.at)) / 60000)) : null;
  result.light = lightFor(result.ageMinutes, every, result.up);
  result.overdueMinutes = result.ageMinutes != null ? Math.max(0, result.ageMinutes - every) : null;
  if (result.failuresLast24h) result.problems.push(result.failuresLast24h + ' failed publish attempt(s) in the last 24 h');
  return result;
}

export async function checkAll(config, { now = Date.now(), concurrency = 12 } = {}) {
  const sites = config.sites ?? [];
  const out = new Array(sites.length);
  let i = 0;
  const worker = async () => { while (i < sites.length) { const k = i++; out[k] = await checkSite(sites[k], { now, defaultEvery: config.defaultEveryMinutes }).catch(e => ({ domain: sites[k].domain, light: 'red', up: false, problems: ['Checker error: ' + (e?.message ?? 'unknown')] })); } };
  await Promise.all(Array.from({ length: Math.min(concurrency, sites.length) }, worker));
  const count = l => out.filter(r => r.light === l).length;
  return {
    checkedAt: new Date(now).toISOString(),
    totals: { sites: out.length, green: count('green'), yellow: count('yellow'), red: count('red'), grey: count('grey'),
      postsLast24h: out.reduce((n, r) => n + (r.postsLast24h || 0), 0),
      failuresLast24h: out.reduce((n, r) => n + (r.failuresLast24h || 0), 0),
      knownValue: out.reduce((n, r) => n + (typeof r.value === 'number' ? r.value : 0), 0) },
    sites: out,
  };
}
