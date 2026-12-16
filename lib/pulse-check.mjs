// Live post pulse: checks each site's real public output right now.
// No cached snapshots, no heartbeats counted as posts. A post counts only if the site itself
// publishes a dated item (receipt, feed item or article JSON-LD) on its own domain.

const UA = 'MarkEtt-PostPulse/1.0 (+https://markett-ca.vercel.app/pulse)';
const TIMEOUT_MS = 6000;
// The homepage check includes TLS and any apex-to-www redirect. Make a single request.
const HOME_TIMEOUT_MS = 10000;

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

async function get(url, timeout = TIMEOUT_MS) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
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
    const link = decode(tag('link') ?? href);
    if (!link) continue;
    const url = sameSite(link, base, domain);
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


// Dated links on listing pages: <time datetime> next to a same-site link.
export function fromListing(html, base, domain, now) {
  const out = [];
  const text = String(html);
  for (const m of text.matchAll(/<time\b[^>]*datetime=["']([^"']+)["'][^>]*>/gi)) {
    const t = validDate(m[1], now); if (!t) continue;
    const context = text.slice(Math.max(0, m.index - 2500), m.index);
    // A standalone journal update label is not a dateline for a previous service link.
    if (/<p\b[^>]*>[^<>]*latest (?:article|post)\s*:\s*$/i.test(context)) continue;
    const before = context.split(/<article\b|<\/article>/i).pop();
    const after = text.slice(m.index, m.index + 1500);
    const hrefs = [...before.matchAll(/href=["']([^"'#]+)["']/gi)].map(x => x[1]).reverse().concat([...after.matchAll(/href=["']([^"'#]+)["']/gi)].map(x => x[1]));
    for (const h of hrefs) {
      const url = sameSite(h, base, domain);
      if (!url) continue;
      const path = new URL(url).pathname.replace(/\/+$/, '');
      if (!path || /^\/(blog|resources|journal|news|guides|articles|cities|contact|about|tag|category)?$/i.test(path) || /\.(xml|json|png|jpe?g|webp|svg|css|js)$/i.test(path)) continue;
      out.push({ at: t, url, title: '', how: 'dated link on the site' });
      break;
    }
  }
  return out;
}

async function articleDate(url, domain, now) {
  try {
    const r = await get(url);
    if (r.status !== 200) return null;
    const found = fromPage(r.text, r.url, domain, now);
    const m = /<meta\b[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i.exec(r.text);
    const t = m && validDate(m[1], now);
    if (t) found.push({ at: t, url: r.url, title: decode(/<title>([\s\S]*?)<\/title>/i.exec(r.text)?.[1]), how: 'article date on the site' });
    const own = found.filter(x => x.url.replace(/\/$/, '') === r.url.replace(/\/$/, '')).sort((a, b) => b.at - a.at)[0] ?? found.sort((a, b) => b.at - a.at)[0];
    if (own && !own.title) own.title = decode(/<title>([\s\S]*?)<\/title>/i.exec(r.text)?.[1]);
    return own ?? null;
  } catch { return null; }
}

export function lightFor(ageMinutes, everyMinutes, reachable) {
  if (!reachable) return 'red';
  if (ageMinutes == null) return 'grey';
  if (ageMinutes <= everyMinutes) return 'green';
  if (ageMinutes <= everyMinutes * 2) return 'yellow';
  return 'red';
}

function postKey(url) {
  const key = new URL(url);
  key.hostname = bare(key.hostname);
  key.hash = '';
  key.pathname = key.pathname.replace(/\/+$/, '');
  return key.href;
}

function markedAt(row, now) {
  const stamp = Date.parse(row?.last_marked_at);
  return stamp <= now ? stamp : null;
}

export async function checkSite(site, { now = Date.now(), defaultEvery = 1440, writtenP } = {}) {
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
    const r = await get(home, HOME_TIMEOUT_MS);
    result.httpStatus = r.status;
    result.up = r.status >= 200 && r.status < 400;
    homeHtml = r.text;
    if (!result.up) result.problems.push('Homepage returned HTTP ' + r.status);
    if (/domain.{0,30}(for sale|parked)|buy this domain/i.test(homeHtml)) { result.up = false; result.problems.push('Domain looks parked / for sale'); }
    items.push(...fromPage(homeHtml, r.url, domain, now));
  } catch (e) {
    result.problems.push(e?.name === 'TimeoutError' ? 'Homepage timed out after 10 seconds' : 'Site is not loading');
  }
  // If a publisher claims a release, look for public evidence even without a cadence.
  // All workers share one concurrent lookup. Down sites and unclaimed hosts stay cheap.
  if (site.everyMinutes === null && (!result.up || !markedAt((await writtenP)?.[bare(domain)], now))) {
    Object.assign(result, { uptimeOnly: true, everyMinutes: null, overdueMinutes: null, ageMinutes: null, light: result.up ? 'green' : 'red' });
    result.stock = await stock;
    return result;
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
  // 4. Listing pages (blog/journal/resources) and homepage dated links
  items.push(...fromListing(homeHtml, home, domain, now));
  const listingLinks = [...new Set([...homeHtml.matchAll(/href=["']([^"'#?]+)["']/gi)].map(m => m[1])
    .filter(h => /\/(blog|resources|journal|news|articles|guides|insights|posts)\/?$/i.test(h)))].slice(0, 2);
  for (const l of [...new Set([...listingLinks, '/blog/'])].slice(0, 3)) {
    const url = sameSite(l, home, domain); if (!url) continue;
    try { const r = await get(url); if (r.status === 200) { items.push(...fromListing(r.text, r.url, domain, now), ...fromPage(r.text, r.url, domain, now)); } } catch {}
  }
  // 5. Newest pages in the sitemap: open the most recently changed ones and read the article's own date
  try {
    const r = await get(new URL('/sitemap.xml', home).href);
    if (r.status === 200) {
      const known = new Set(items.map(i => i.url.replace(/\/$/, '')));
      const entries = [...r.text.matchAll(/<url>([\s\S]*?)<\/url>/gi)].map(m => ({ loc: decode(/<loc>([\s\S]*?)<\/loc>/i.exec(m[1])?.[1]), mod: Date.parse(decode(/<lastmod>([\s\S]*?)<\/lastmod>/i.exec(m[1])?.[1])) }))
        .filter(e => e.loc && Number.isFinite(e.mod) && sameSite(e.loc, home, domain) && new URL(e.loc).pathname.length > 1 && !known.has(e.loc.replace(/\/$/, '')))
        .sort((a, b) => b.mod - a.mod);
      const newestKnown = Math.max(0, ...items.map(i => i.at));
      const cands = entries.filter(e => e.mod > newestKnown - 86_400_000).slice(0, 3);
      const got = await Promise.all(cands.map(e => articleDate(e.loc, domain, now)));
      items.push(...got.filter(Boolean));
    }
  } catch {}
  // Pick the newest real post
  const seen = new Map();
  for (const it of items) {
    const key = postKey(it.url);
    const previous = seen.get(key);
    // Listing dates are often date-only. Prefer the actual article, feed or receipt.
    const weak = p => p.how === 'dated link on the site';
    if (!previous || (weak(previous) !== weak(it) ? weak(previous) : it.at > previous.at)) {
      seen.set(key, { ...it, title: it.title || previous?.title });
    } else if (!previous.title && it.title) previous.title = it.title;
  }
  const posts = [...seen.values()].sort((a, b) => b.at - a.at);
  result.postsLast24h = posts.filter(p => now - p.at <= 86_400_000).length;
  if (posts[0] && !posts[0].title) { const a = await articleDate(posts[0].url, domain, now); if (a?.title) posts[0].title = a.title; }
  if (posts[0]) {
    const p = posts[0];
    result.lastPost = { at: new Date(p.at).toISOString(), url: p.url, title: p.title || p.url, how: p.how, trigger: p.trigger || 'Trigger unverified' };
  } else if (result.up) {
    result.problems.push("Can't find any dated posts on the site");
  }
  result.stock = await stock;
  if (result.stock?.low) result.problems.push('Low inventory: '+result.stock.count+' left. Refill to 30.');
  result.ageMinutes = result.lastPost ? Math.max(0, Math.round((now - Date.parse(result.lastPost.at)) / 60000)) : null;
  result.light = lightFor(result.ageMinutes, every, result.up);
  result.overdueMinutes = result.ageMinutes != null ? Math.max(0, result.ageMinutes - every) : null;
  if (site.everyMinutes === null) {
    result.uptimeOnly = true; result.everyMinutes = null; result.overdueMinutes = null;
    result.problems = result.problems.filter(p => !/dated posts/i.test(p));
    result.light = result.up ? 'green' : 'red';
  }
  if (result.failuresLast24h) result.problems.push(result.failuresLast24h + ' failed attempts to publish in the last 24 h');
  return result;
}


const WRITTEN_URL = 'https://ppdnkogmsfwhhknayolb.supabase.co/rest/v1/pulse_marked_published?select=*';
const WRITTEN_KEY = 'sb_publishable_zXeYabJN2tI2xJ9b3fiH5Q_CRuS5O8D';
// Posts our writing system has marked "published", per site (counts only).
export async function fetchWritten() {
  try {
    const r = await fetch(WRITTEN_URL, { headers: { apikey: WRITTEN_KEY, Authorization: 'Bearer ' + WRITTEN_KEY }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const rows = await r.json();
    return Object.fromEntries(rows.map(x => [String(x.domain).toLowerCase(), x]));
  } catch { return null; }
}
// Compare "written and marked published" with what is actually on the live site.
export function compareWritten(result, row, now) {
  if (!row) return result;
  const marked = markedAt(row, now);
  const live = result.lastPost ? Date.parse(result.lastPost.at) : null;
  result.written = { last: marked ? new Date(marked).toISOString() : null, last24h: row.marked_24h ?? 0, last7d: row.marked_7d ?? 0, queued: row.queued_ahead ?? null, held: row.held_total ?? 0 };
  const gapHours = marked ? ((live == null ? marked + 1 : marked) - (live ?? 0)) / 3600000 : 0;
  result.writtenNotLive = Boolean(marked && result.up && (live == null || gapHours > 12));
  if (result.writtenNotLive) {
    result.light = 'red';
    const when = d => new Date(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Vancouver' });
    result.problems.unshift('Posts written but NOT reaching the site: ' + (row.marked_7d ?? 0) + ' marked published this week (newest ' + when(marked) + '), newest on the site ' + (live ? when(live) : 'none found'));
  }
  return result;
}

export async function checkAll(config, { now = Date.now(), concurrency = 24 } = {}) {
  const sites = config.sites ?? [];
  const out = new Array(sites.length);
  const writtenP = fetchWritten();
  let i = 0;
  const worker = async () => { while (i < sites.length) { const k = i++; out[k] = await checkSite(sites[k], { now, defaultEvery: config.defaultEveryMinutes, writtenP }).catch(e => ({ domain: sites[k].domain, light: 'red', up: false, problems: ['Checker error: ' + (e?.message ?? 'unknown')] })); } };
  await Promise.all(Array.from({ length: Math.min(concurrency, sites.length) }, worker));
  const written = await writtenP;
  if (written) for (const r of out) if (r && r.domain) compareWritten(r, written[bare(r.domain)], now);
  const count = l => out.filter(r => r.light === l).length;
  return {
    checkedAt: new Date(now).toISOString(),
    totals: { sites: out.length, up: out.filter(r => r.up).length, down: out.filter(r => !r.up).map(r => r.domain), green: count('green'), yellow: count('yellow'), red: count('red'), grey: count('grey'), uptimeOnly: out.filter(r => r.uptimeOnly).length, writtenNotLive: out.filter(r => r.writtenNotLive).length, writtenSource: written ? 'ok' : 'unavailable',
      postsLast24h: out.reduce((n, r) => n + (r.postsLast24h || 0), 0),
      failuresLast24h: out.reduce((n, r) => n + (r.failuresLast24h || 0), 0),
      knownValue: out.reduce((n, r) => n + (typeof r.value === 'number' ? r.value : 0), 0) },
    sites: out,
  };
}
