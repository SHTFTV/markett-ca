import {listingSite,readListingProof,applyListingProgress} from './listing-progress.mjs';
import {scheduleFor,watchReleases,applyChecks} from './release-watch.mjs';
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
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && bare(u.hostname) === bare(domain) ? u.href : null;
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

const validDate = (d, now, requireTime = false) => {
  if (requireTime && !/\d{1,2}:\d{2}/.test(d)) return null;
  const t = Date.parse(d);
  return Number.isFinite(t) && t <= now + 5 * 60_000 ? t : null;
};

// A bare calendar date is credible only on the matching article page, not a
// listing, feed or sitemap. Never turn it into a release at midnight UTC.
const localDay = (when, timeZone) => new Date(when).toLocaleDateString('sv-SE', { timeZone });
function articleTime(value, now, zone, confirmed) {
  const at = validDate(value, now, zone);
  if (at) return { at };
  if (zone && confirmed && /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= localDay(now, zone)
      && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value) {
    return { at: null, date: value };
  }
  return null;
}

export function fromReceipts(json, domain, now, zone) {
  const events = Array.isArray(json?.events) ? json.events : [];
  const live = [], failed = [], holds = [], alerts = [], sourceHolds = [];
  for (const e of events) {
    if (e?.testOnly) continue;
    if (e?.status === 'done') {
      const t = validDate(e.publishedAt ?? e.verifiedAt, now, zone);
      const url = e.url && sameSite(e.url, 'https://' + domain + '/', domain);
      if (t && url) live.push({ at: t, url, title: decode(e.title), how: 'site publication receipt', trigger: e.authoringMode === 'manual-editorial' || ['manual','workflow_dispatch'].includes(e.runTrigger) ? 'Manual' : e.nativeScheduledGenerationVerified === true && e.verifiedAt && e.runUrl ? 'Scheduled and verified' : 'Trigger unverified' });
    } else if (e?.status === 'failed') {
      const t = validDate(e.checkedAt ?? e.at, now);
      // A property that fails editorial review has never been submitted for publication.
      const candidate = domain === 'loveourlistings.com' &&
        e.id?.startsWith('loveourlistings.com:hold:') && !!e.sourceUrl;
      // A feed fetch and a failed publication have separate receipts. The
      // publisher also emits failed:<run> when every source is unavailable.
      const feed = domain==='theminingminute.com' && (!e.site || e.site===domain) &&
        !e.url && !e.publishedAt && /^https:\/\//.test(e.sourceUrl) &&
        /^source-hold:([a-z0-9._-]{1,100})$/i.exec(e.id);
      if (feed) {
        const run = /^https:\/\/github\.com\/SHTFTV\/theminingminute\.com\/actions\/runs\/(\d+)$/.exec(e.runUrl);
        const reason = /^HTTP [45]\d\d\b/.exec(e.reason)?.[0];
        if (t && t<=now && now-t<=86_400_000 && !e.resolvedAt) sourceHolds.push({at:t,id:feed[1],http:reason??null,run:run?.[1]??null});
        continue;
      }
      const monitor = (domain === 'theminingminute.com' || domain===listingSite) && e.id?.startsWith('role-alert:');
      if (t && !e.resolvedAt) (monitor ? alerts : candidate ? holds : failed).push({ at: t, title: decode(e.title), runUrl: e.runUrl ?? null });
    }
  }
  return { live, failed, holds, alerts, sourceHolds };
}

export function fromFeed(xml, base, domain, now, zone, undated) {
  const out = [];
  for (const m of String(xml).matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const s = m[2];
    const tag = k => new RegExp('<' + k + '\\b[^>]*>([\\s\\S]*?)</' + k + '>', 'i').exec(s)?.[1];
    const href = /<link\b[^>]*href=["']([^"']+)["']/i.exec(s)?.[1];
    const link = decode(tag('link') ?? href);
    if (!link) continue;
    const url = sameSite(link, base, domain);
    const stamp = decode(tag('pubDate') ?? tag('published') ?? tag('updated') ?? tag('dc:date'));
    const t = validDate(stamp, now, zone);
    if (url && t) out.push({ at: t, url, title: decode(tag('title')), how: 'site RSS/Atom feed' });
    else if (url && (!stamp || /^\d{4}-\d{2}-\d{2}$/.test(stamp))) undated?.add(url);
  }
  return out;
}

export function fromPage(html, base, domain, now, zone, verifiedPage = false) {
  const out = [];
  for (const m of String(html).matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const visit = x => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) return x.forEach(visit);
        const types = [x['@type']].flat();
        if (types.some(t => /^(NewsArticle|BlogPosting|Article|Report)$/.test(t)) && x.datePublished) {
          const url = sameSite(x.url ?? x.mainEntityOfPage?.['@id'] ?? x.mainEntityOfPage ?? base, base, domain);
          const t = articleTime(x.datePublished, now, zone, verifiedPage);
          if (url && t) out.push({ ...t, url, title: decode(x.headline ?? x.name), how: 'article date on the site' });
        }
        Object.values(x).forEach(visit);
      };
      visit(JSON.parse(m[1]));
    } catch { /* ignore broken JSON-LD */ }
  }
  return out;
}


// Dated links on listing pages: <time datetime> next to a same-site link.
export function fromListing(html, base, domain, now, zone) {
  const out = [];
  const text = String(html);
  for (const m of text.matchAll(/<time\b[^>]*datetime=["']([^"']+)["'][^>]*>/gi)) {
    const t = validDate(m[1], now, zone); if (!t) continue;
    const context = text.slice(Math.max(0, m.index - 2500), m.index);
    // A standalone journal update label is not a dateline for a previous service link.
    if (/<p\b[^>]*>[^<>]*latest (?:article|post|content update)\s*:\s*$/i.test(context)) continue;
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

function festivalDate(html) {
  const m = /<main>\s*<header>\s*<small>Vendor guides\s*·\s*Langley, BC\s*·\s*([A-Za-z]+) (\d{1,2}), (\d{4})<\/small>\s*<h1>/i.exec(html);
  if (!m) return null;
  const month = 'january february march april may june july august september october november december'.split(' ').indexOf(m[1].toLowerCase()) + 1;
  return month ? [m[3], String(month).padStart(2,'0'), m[2].padStart(2,'0')].join('-') : null;
}

// Links are discovery hints only. Follow a bounded set of public article
// paths when dates are missing from a journal, feed or sitemap.
const storyPath = /^\/(?:articles?|blog|guides|insights|journal|merch|news|posts|projects|resources|stories)\/[^/]+/i;
function publicArticle(u) {
  return u.pathname !== '/' && !/\/(?:drafts?|preview|admin|api|login|private|wp-admin)(?:\/|$)/i.test(u.pathname) &&
    !/[?&](?:draft|preview)(?:[=&]|$)/i.test(u.search);
}
function articleLinks(html, base, domain, candidates, related) {
  for (const m of html.matchAll(/<a\b[^>]*\shref\s*=\s*["']([^"'#]+)["']/gi)) {
    try {
      const link = new URL(decode(m[1]), base);
      if (!storyPath.test(link.pathname)) continue;
      if (sameSite(link, base, domain)) candidates.add(link.href);
      else if (link.protocol === 'https:' && related.size < 20) related.add(postKey(link));
    } catch { /* malformed link */ }
  }
}

function pageAttribute(tag, name) {
  return new RegExp('\\s' + name + '\\s*=\\s*["\']([^"\']*)["\']', 'i').exec(tag)?.[1];
}

// Only accept an explicit publication byline inside the main article.
// A footer copyright, review date or year in a headline is not a dateline.
function printedDate(html) {
  const article = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1];
  if (!article || !/<h1\b/i.test(article)) return null;
  const match = /<p\b[^>]*>\s*Published\s*:?\s*([a-z]+) (\d{1,2}), (\d{4})(?=\s*<|\s*[·|])/i.exec(article);
  if (!match) return null;
  const month = 'january february march april may june july august september october november december'.split(' ').indexOf(match[1].toLowerCase()) + 1;
  return month ? [match[3],String(month).padStart(2,'0'),match[2].padStart(2,'0')].join('-') : null;
}

async function articleDate(url, domain, now, zone, timeout) {
  try {
    const r = await get(url, timeout);
    if (r.status !== 200 || !sameSite(r.url, url, domain) || postKey(r.url) !== postKey(url)) return null;
    const canonical = (r.text.match(/<link\b[^>]*>/gi) || []).find(tag => pageAttribute(tag, 'rel')?.toLowerCase() === 'canonical');
    const href = canonical && pageAttribute(canonical, 'href');
    if (href && postKey(new URL(decode(href), r.url)) !== postKey(r.url)) return null;
    const found = fromPage(r.text, r.url, domain, now, zone, true);
    if (domain === 'livingwellfestivals.com' && zone && postKey(url) === postKey(r.url)) {
      const stamp = festivalDate(r.text);
      const day = stamp && articleTime(stamp, now, zone, true);
      if (day) found.push({ ...day, url:r.url, title:decode(/<h1>([^<]+)<\/h1>/i.exec(r.text)?.[1]), how:'Festival guide dateline' });
    }
    const meta = (r.text.match(/<meta\b[^>]*>/gi) || []).find(tag => pageAttribute(tag, 'property') === 'article:published_time');
    const t = meta && articleTime(pageAttribute(meta,'content'), now, zone, true);
    if (t) found.push({ ...t, url: r.url, title: decode(/<title>([\s\S]*?)<\/title>/i.exec(r.text)?.[1]), how: 'article date on the site' });
    const matching = found.filter(x => postKey(x.url) === postKey(r.url));
    const own = matching.find(p => p.at != null) ?? matching[0];
    if (own && !own.title) own.title = decode(/<title>([\s\S]*?)<\/title>/i.exec(r.text)?.[1]);
    if (own) return own;
    const stamp = zone && !found.length && printedDate(r.text);
    const date = stamp && articleTime(stamp, now, zone, true);
    return date ? { ...date, url:r.url, title:decode(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(r.text)?.[1]), how:'Published byline on article' } : null;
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

// Some domains publish their journal on www while the apex has a separate
// redirect or an ownership issue. Verify the newest article without changing
// the result of the apex check. Never accept the SPA's generic fallback page.
async function checkWwwPublication(result, now) {
  const origin = 'https://www.' + result.domain;
  try {
    const feed = await get(origin + '/feed.xml');
    if (feed.status !== 200 || new URL(feed.url).origin !== origin) return;
    const wwwPosts = fromFeed(feed.text, feed.url, result.domain, now, 'America/Los_Angeles')
      .filter(p => p.at <= now && new URL(p.url).origin === origin && new URL(p.url).pathname.startsWith('/blog/'))
      .sort((a, b) => b.at - a.at);
    const newest = wwwPosts[0];
    if (!newest) return;
    const page = await get(newest.url);
    if (page.status !== 200 || new URL(page.url).origin !== origin || postKey(page.url) !== postKey(newest.url)) return;
    const match = fromPage(page.text, page.url, result.domain, now, 'America/Los_Angeles').find(p =>
      p.at === newest.at && postKey(p.url) === postKey(newest.url) && p.title === newest.title);
    if (!match) return;
    result.lastPost = { url:newest.url, at:new Date(newest.at).toISOString(), title:newest.title,
      how:'Verified www article and feed', trigger:'Trigger unverified' };
    result.ageMinutes = Math.max(0, Math.round((now - newest.at) / 60000));
    result.postsLast24h = new Set(wwwPosts
      .filter(p => now - p.at <= 86_400_000)
      .map(p => postKey(p.url))).size;
    result.problems.push('The latest article is live on www. The bare domain is still down.');
  } catch { /* Keep the original outage if www is also unavailable. */ }
}

export async function checkSite(site, { now = Date.now(), defaultEvery = 1440, writtenP } = {}) {
  const domain = site.domain;
  const every = Number(site.everyMinutes) || defaultEvery;
  const zone = domain === 'livingwellfestivals.com' ? 'America/Vancouver' :
    [1440,10080].includes(site.everyMinutes) ? (site.dailyDateZone ?? 'America/Los_Angeles') : undefined;
  const home = 'https://' + domain + '/';
  const result = {
    domain, everyMinutes: every, target: site.target ?? null, value: site.value ?? null,
    checkedAt: new Date(now).toISOString(), up: false, httpStatus: null,
    lastPost: null, postsLast24h: 0, failuresLast24h: domain==='theminingminute.com'?null:0, lastFailure: null, problems: [],
  };
  const proofP = domain===listingSite ? readListingProof() : null;
  const stock = (async () => {
    const path = {'mortgagebrokers.pro':'editorial-stock.json','sparkys.tv':'editorial-stock.json','mixedmartialarts.io':'editorial-stock.json','rentafurnace.com':'editorial-stock.json','weddings.io':'editorial-stock.json','painters.tv':'editorial-stock.json','videographers.io':'publishing-status.json','eyespyr.com':'api/journal/status'}[domain];
    if (!path) return null;
    try {
      // Read the magazine queue directly from production. Domain health and releases still use the canonical host.
      const base = domain === 'mixedmartialarts.io' ? 'https://mixedmartialarts-io.vercel.app/' : domain === 'eyespyr.com' ? 'https://www.eyespyr.com/' : home;
      const response = await get(base + path);
      if (response.status !== 200) return null;
      const data = JSON.parse(response.text);
      if (domain === 'mortgagebrokers.pro') {
        if (data.site !== domain || ![data.queued,data.released,data.scheduled].every(n=>Number.isSafeInteger(n)&&n>=0) || data.queued+data.released!==data.scheduled) return null;
        return { count:data.queued,scheduled:true,checkedAt:new Date(now).toISOString(),low:data.queued<=1 };
      }
      if (domain === 'eyespyr.com' || domain === 'mixedmartialarts.io') {
        if (domain === 'mixedmartialarts.io' && (data.site !== domain || !Number.isSafeInteger(data.released) || data.released < 0)) return null;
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
  let homeHtml = '', homeURL = home;
  const undatedFeed = new Set(), listingArticles = new Set(), related = new Set();
  try {
    const r = await get(home, HOME_TIMEOUT_MS);
    result.httpStatus = r.status;
    result.up = r.status >= 200 && r.status < 400;
    homeURL = r.url;
    homeHtml = sameSite(homeURL, home, domain) ? r.text : '';
    if (result.up) {
      const types = new Set();
      function visit(node) {
        if (Array.isArray(node)) return node.forEach(visit);
        if (!node || typeof node !== 'object') return;
        for (const type of [].concat(node['@type'] || []))
          if (typeof type === 'string') types.add(type.slice(0,90));
        if (node['@graph']) visit(node['@graph']);
      }
      for (const m of homeHtml.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
        try { visit(JSON.parse(m[1])); } catch {}
      }
      result.schemaTypes = [...types].slice(0,20);
      result.htmlText = decode(homeHtml.replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1>/gi,'')).trim().length;
    }
    if (!result.up) result.problems.push('Homepage returned HTTP ' + r.status);
    if (/domain.{0,30}(for sale|parked)|buy this domain/i.test(homeHtml)) { result.up = false; result.problems.push('Domain looks parked / for sale'); }
    items.push(...fromPage(homeHtml, r.url, domain, now, zone));
  } catch (e) {
    result.problems.push(e?.name === 'TimeoutError' ? 'Homepage timed out after 10 seconds' : 'Site is not loading');
  }
  // Explicit uptime monitors have no publisher, even if an old claim still exists.
  if (site.uptimeOnly === true) {
    return { ...result, uptimeOnly:true, everyMinutes:null, postsLast24h:null,
      overdueMinutes:null, ageMinutes:null, light:result.up ? 'green' : 'red' };
  }
  // If a publisher claims a release, look for public evidence even without a cadence.
  // All workers share one concurrent lookup. Down sites and unclaimed hosts stay cheap.
  if ((site.everyMinutes === null || (!result.up && site.verifyWwwPublication)) && (!result.up || !markedAt((await writtenP)?.[bare(domain)], now))) {
    Object.assign(result, { uptimeOnly: true, everyMinutes: null, overdueMinutes: null, ageMinutes: null, light: result.up ? 'green' : 'red' });
    if (!result.up && site.verifyWwwPublication === true) await checkWwwPublication(result, now);
    result.stock = await stock;
    return result;
  }
  // 2. Publication receipts (most exact: also reports failures)
  for (const path of [site.receipts, '/publication-results.json'].filter(Boolean)) {
    try {
      const r = await get(new URL(path, home).href);
      if (r.status !== 200 || !sameSite(r.url, home, domain)) continue;
      const receipts = JSON.parse(r.text);
      if (domain==='theminingminute.com' && !Array.isArray(receipts?.events)) continue;
      const { live, failed, holds, alerts, sourceHolds } = fromReceipts(receipts, domain, now, zone);
      items.push(...live);
      if (domain==='theminingminute.com') {
        // Older holds on retired feeds remain in source history.
        result.sourceHolds=sourceHolds.sort((a,b)=>b.at-a.at);
        for (const feed of sourceHolds)
          result.problems.push('Source unavailable · '+feed.id+(feed.http?' · '+feed.http:''));
      }
      if (alerts.length) {
        result.monitorAlerts = alerts;
        for (const alert of alerts) result.problems.push('Monitoring · '+alert.title.replace(/[<>]/g,'').slice(0,155));
      }
      result.candidateHoldsLast24h = holds.filter(h => now - h.at <= 86_400_000).length;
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
      if (r.status !== 200 || !sameSite(r.url, home, domain)) continue;
      const found = fromFeed(r.text, r.url, domain, now, zone, undatedFeed);
      if (found.length) { items.push(...found); feedFound = true; break; }
    } catch { /* try next */ }
  }
  // ProMows can serve an older apex listing while www has the current edition.
  // Check the canonical archive and a fresh copy of its RSS if the initial read is stale.
  if (domain === 'promows.com' && !items.some(p => p.at && now - p.at < 86400000 && p.how !== 'dated link on the site')) {
    const origin = 'https://www.promows.com';
    await Promise.all(['/blog', '/feed.xml'].map(async path => {
      try {
        const response = await get(origin + path + '?pulse=' + Math.floor(now / 300000), 10000);
        if (response.status !== 200 || new URL(response.url).origin !== origin) return;
        const read = path === '/blog' ? fromPage : fromFeed;
        for (const p of read(response.text, response.url, domain, now, zone)) {
          const url = new URL(p.url);
          if (!url.pathname.startsWith('/blog/') || !p.at || p.at > now) continue;
          url.hostname = 'www.promows.com';
          items.push({ ...p, url:url.href });
        }
      } catch { /* Retain only verified results from other reads. */ }
    }));
  }
  // 4. Listing pages (blog/journal/resources) and homepage dated links
  items.push(...fromListing(homeHtml, homeURL, domain, now, zone));
  const listingLinks = [...new Set([...homeHtml.matchAll(/href=["']([^"'#?]+)["']/gi)].map(m => m[1])
    .filter(h => /\/(blog|resources|journal|news|articles|guides|insights|posts)\/?$/i.test(h)))].slice(0, 2);
  for (const l of [...new Set([...listingLinks, '/blog/'])].slice(0, 3)) {
    const url = sameSite(l, home, domain); if (!url) continue;
    try {
      const r = await get(url);
      if (r.status !== 200 || !sameSite(r.url, home, domain)) continue;
      items.push(...fromListing(r.text, r.url, domain, now, zone), ...fromPage(r.text, r.url, domain, now, zone));
      if (!items.length) articleLinks(r.text, r.url, domain, listingArticles, related);
    } catch { /* try the other listings */ }
  }
  if (!items.length) articleLinks(homeHtml, homeURL, domain, listingArticles, related);
  // Confirm the Festival's collective vendor listing on the individual story pages.
  if (domain === 'livingwellfestivals.com' && result.up) {
    try {
      const listing = await get(home+'blog/');
      const cards = /<section id="vendor-guides"[^>]*>([\s\S]*?)<\/section>/i.exec(listing.text)?.[1] || '';
      const links = [...new Set([...cards.matchAll(/href="(\/[a-z0-9-]+\/)"/gi)].map(m=>m[1]))].slice(0, 6);
      const guides = await Promise.all(links.map(path=>articleDate(new URL(path,home).href,domain,now,zone)));
      items.push(...guides.filter(Boolean));
    } catch { /* Keep the other confirmed posts. */ }
  }
  // 5. Newest pages in the sitemap: open the most recently changed ones and read the article's own date
  const checked = new Set(), foreignSitemap = new Set();
  try {
    const r = await get(new URL('/sitemap.xml', home).href);
    if (r.status === 200 && sameSite(r.url, home, domain)) {
      const known = new Set(items.map(i => postKey(i.url)));
      const entries = [];
      for (const [,xml] of r.text.matchAll(/<url\b[^>]*>([\s\S]*?)<\/url>/gi)) {
        const loc = decode(/<loc>([\s\S]*?)<\/loc>/i.exec(xml)?.[1]);
        if (!loc || !URL.canParse(loc, home)) continue;
        const link = new URL(loc, home);
        if (!sameSite(link, home, domain)) {
          if (link.protocol === 'https:' && storyPath.test(link.pathname) && /^[a-z0-9.-]+$/.test(link.hostname))
            foreignSitemap.add(bare(link.hostname));
          continue;
        }
        if (!publicArticle(link) || known.has(postKey(link))) continue;
        known.add(postKey(link));
        if (!items.length && storyPath.test(link.pathname)) listingArticles.add(link.href);
        const mod = Date.parse(decode(/<lastmod>([\s\S]*?)<\/lastmod>/i.exec(xml)?.[1]));
        if (Number.isFinite(mod)) entries.push({loc:link.href, mod});
      }
      const dated = entries.sort((a, b) => b.mod - a.mod);
      const newestKnown = Math.max(0, ...items.map(i => i.at));
      const cands = dated.filter(e => e.mod > newestKnown - 86_400_000).slice(0, 3);
      for (const e of cands) checked.add(postKey(e.loc));
      const got = await Promise.all(cands.map(e => articleDate(e.loc, domain, now, zone)));
      items.push(...got.filter(Boolean));
    }
  } catch {}
  // Undated feed items can precede older, timed items. Check them first,
  // then use journal links if the conventional sweep found no dated posts.
  if (result.up && (undatedFeed.size || !items.length)) {
    for (const item of items) checked.add(postKey(item.url));
    const pending = [];
    for (const href of [...undatedFeed, ...(!items.length ? listingArticles : [])]) {
      const u = new URL(href);
      if (!publicArticle(u) || checked.has(postKey(u))) continue;
      checked.add(postKey(u));
      pending.push(articleDate(href,domain,now,zone,3500));
      if (pending.length === 5) break;
    }
    items.push(...(await Promise.all(pending)).filter(Boolean));
    if (!items.length && related.size) result.relatedLinks = [...related];
  }
  // This is a wire listing. Keep third-party releases out of the owned post count.
  if (domain === 'pressrelease.ltd' && result.up) {
    try {
      const wire = await get('https://pressrelease.ltd/api/articles?limit=50');
      if (wire.status !== 200 || !sameSite(wire.url,home,domain)) throw Error();
      const rows = JSON.parse(wire.text).articles;
      for (const row of rows) {
        const at = validDate(row.publishedAt,now,true);
        if (row.source !== 'TMX Newsfile' || !row.title || !at || at>now ||
            !/^https:\/\/www\.newsfilecorp\.com\/release\/\d+\/[a-z0-9._%~-]+$/i.test(row.link)) continue;
        items.push({at,url:row.link,title:decode(row.title),how:'TMX Newsfile wire',trigger:'Syndicated'});
      }
    } catch { result.problems.push('Mining wire unavailable'); }
  }
  // Pick the newest real post
  // This journal lists every public post in RSS. Nearby dates in the guide cards
  // can otherwise count navigation links and give the November archive a new date.
  if (domain === 'mortgagebrokers.pro' && feedFound) {
    const journal = items.filter(p => p.how === 'site RSS/Atom feed' && /^\/journal\/[a-z0-9-]+\/?$/.test(new URL(p.url).pathname) && p.at <= now);
    if (journal.length) items = journal;
  }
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
  const posts = [...seen.values()].sort((a, b) => {
    if (!a.date && !b.date) return b.at - a.at;
    // On the same civil day the timed record is more informative.
    return (b.date ?? localDay(b.at, zone)).localeCompare(a.date ?? localDay(a.at, zone))
      || Number(!!a.date) - Number(!!b.date);
  });
  if(site.editionHoursPT){
    result.editionHoursPT=site.editionHoursPT;
    result.postsTodayPT=posts.filter(p=>p.at!=null && p.at<=now && localDay(p.at,'America/Los_Angeles')===localDay(now,'America/Los_Angeles')).length;
  }
  result.postsLast24h = posts.filter(p => p.at != null && now - p.at <= 86_400_000).length;
  if (site.videoFeed && posts.length) {
    result.videosLast24h = result.postsLast24h;
    result.postsLast24h = 0;
    posts[0].how = 'Video feed · original upload date';
  }
  if (domain === 'pressrelease.ltd') {
    result.wireLast24h = posts.filter(p => p.trigger === 'Syndicated' && now-p.at <= 86400000).length;
    result.postsLast24h -= result.wireLast24h;
  }
  if (zone && posts.some(p => p.date && p.date >= localDay(now - 86_400_000, zone))) {
    result.timedPostsLast24h = result.postsLast24h;
    result.postsLast24h = null;
  }
  if (posts[0] && !posts[0].title) { const a = await articleDate(posts[0].url, domain, now, zone); if (a?.title) posts[0].title = a.title; }
  if (posts[0]) {
    const p = posts[0];
    const when = p.date ? { at: null, date: p.date, timeZone: zone } : { at: new Date(p.at).toISOString() };
    result.lastPost = { ...when, url: p.url, title: p.title || p.url, how: p.how, trigger: p.trigger || 'Trigger unverified' };
  } else if (result.up) {
    result.postsLast24h = null;
    result.problems.push(undatedFeed.size || listingArticles.size
      ? 'Article links found. No publication date verified.'
      : 'No dated post verified on this site.');
    if (foreignSitemap.size) result.problems.push('Sitemap points to articles on ' + [...foreignSitemap].slice(0,2).join(' and ') + '.');
  }
  result.stock = await stock;
  if (result.stock?.low) result.problems.push(domain === 'mortgagebrokers.pro' ? 'Weekly reserve: '+result.stock.count+' left. Refill to 4.' : 'Low inventory: '+result.stock.count+' left. Refill to 30.');
  result.ageMinutes = result.lastPost?.at ? Math.max(0, Math.round((now - Date.parse(result.lastPost.at)) / 60000)) : null;
  result.light = lightFor(result.ageMinutes, every, result.up);
  if (result.lastPost?.date) {
    // Subtract calendar ordinals, not elapsed hours across a DST boundary.
    result.ageDays = (Date.parse(localDay(now, zone)) - Date.parse(result.lastPost.date)) / 86_400_000;
    if (result.up) result.light = result.ageDays === 0 ? 'green' : result.ageDays === 1 ? 'yellow' : 'red';
  }
  result.overdueMinutes = result.ageMinutes != null ? Math.max(0, result.ageMinutes - every) : null;
  if (site.everyMinutes === null) {
    result.uptimeOnly = true; result.everyMinutes = null; result.overdueMinutes = null;
    result.problems = result.problems.filter(p => !/dated post|No publication date verified/i.test(p));
    result.light = result.up ? 'green' : 'red';
  }
  if (proofP) applyListingProgress(result, await proofP, now);
  if (result.failuresLast24h) result.problems.push(result.failuresLast24h +
    (result.failuresLast24h===1?' failed attempt':' failed attempts')+' to publish in the last 24 h');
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
  const live = result.lastPost?.at ? Date.parse(result.lastPost.at) : null;
  const day = result.lastPost?.date;
  result.written = { last: marked ? new Date(marked).toISOString() : null, last24h: row.marked_24h ?? 0, last7d: row.marked_7d ?? 0, queued: row.queued_ahead ?? null, held: row.held_total ?? 0 };
  const gapHours = marked ? ((live == null ? marked + 1 : marked) - (live ?? 0)) / 3600000 : 0;
  result.writtenNotLive = Boolean(marked && result.up && (day
    ? localDay(marked, result.lastPost.timeZone) > day
    : live == null || gapHours > 12));
  if (result.writtenNotLive) {
    result.light = 'red';
    const when = d => new Date(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'America/Vancouver' });
    result.problems.unshift('Posts written but NOT reaching the site: ' + (row.marked_7d ?? 0) + ' marked published this week (newest ' + when(marked) + '), newest on the site ' + (day ?? (live ? when(live) : 'none found')));
  }
  return result;
}

const deskEast='America/New_York', deskWest='America/Los_Angeles';
function miningMinute(at,timeZone) {
  const [hour,minute]=new Intl.DateTimeFormat('en-GB',{timeZone,hourCycle:'h23',hour:'2-digit',minute:'2-digit'}).format(at).split(':').map(Number);
  return hour*60+minute;
}
function miningClock(now) {
  const east=miningMinute(now,deskEast);
  return east<300 || miningMinute(now,deskWest)>=960 ? null : east-300;
}
function miningTarget(now,elapsed,last,interval) {
  const label=at=>new Date(at).toLocaleString('en-GB',{timeZone:deskWest,day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})+' PT';
  const day=Date.parse(localDay(now,deskEast));
  // The 05:00 ET opening and 12:00 UTC reference are both after the DST change.
  const opening=day=>{
    const noon=day+12*3600000;
    return noon+(300-miningMinute(noon,deskEast))*60000;
  };
  const today=opening(day);
  const nextOpen=now<today?today:opening(day+86400000);
  const resume=()=>({nextTarget:'Reopens '+label(nextOpen)+' · 05:00 ET',nextOpenAt:new Date(nextOpen).toISOString()});
  if (elapsed===null) return resume();
  const published=Date.parse(last?.at);
  if (!Number.isFinite(published) || published>now) return {nextTarget:'Waiting for a verified publication time'};
  // A new day starts its own active clock. Never project a deadline into the break.
  const due=Math.max(today,published)+interval*60000;
  if (miningClock(due)===null) return resume();
  return {nextTarget:(due<=now?'Target was ':'Next target ')+label(due),nextTargetAt:new Date(due).toISOString()};
}

// Keep source activity separate from publication receipts. In particular a push
// or manual run must never reset the automatic publisher's heartbeat.
async function miningScan(now, signal) {
  try {
    const res = await fetch('https://theminingminute.com/publishing-status.json', {
      signal, redirect:'error', cache:'no-store', headers:{'User-Agent':UA, Accept:'application/json'}
    });
    if (!res.ok) return null;
    const s = await res.json();
    const time = value => {
      const t = typeof value === 'string' ? validDate(value, now, true) : null;
      return t && t <= now ? new Date(t).toISOString() : null;
    };
    const at = time(s.lastAutomaticRunAt);
    const feeds = Array.isArray(s.sourceHealth) ? s.sourceHealth : [];
    const healthy = feeds.filter(f => f?.status === 'ok' && time(f.fetchedAt) &&
      Date.parse(f.fetchedAt) >= Date.parse(at)).length;
    const success = new Set(['nothing-new','items-skipped','built-for-publication','published-and-verified',
      'partially-published-and-verified','pending-reverification','reverified-existing','media-repair-prepared']);
    const failed = [s.status,s.lastAutomaticOutcome].some(v => /-failed$|^budget-cap-reached$/.test(v));
    const confirmed = success.has(s.lastAutomaticOutcome) && success.has(s.status) && healthy > 0;
    const limited = healthy < feeds.length || s.collectionHealth?.status !== 'healthy';
    const state = failed ? 'failed' : !at ? 'unknown' : now-Date.parse(at) > 20*60000 ? 'late'
      : !confirmed ? 'unknown' : limited ? 'partial' : 'active';
    const d = s.discovery;
    const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
    const discovery = time(d?.lastScanAt) && count(d.checked) !== null && count(d.healthy) !== null &&
      d.healthy <= d.checked ? {at:time(d.lastScanAt),checked:d.checked,healthy:d.healthy,
        newItems:count(d.newItems),ready:count(d.ready)} : null;
    const q=s.intakeSummary, asOf=time(q?.asOf);
    const intake=asOf && [q.pending,q.heldForReview,q.awaitingVerification].every(n=>count(n)!==null)
      ? {asOf,pending:q.pending,heldForReview:q.heldForReview,awaitingVerification:q.awaitingVerification,readyToPublish:count(q.readyToPublish)}
      : null;
    // A failed runner startup can leave the last completed scan untouched.
    // Discard the observation as soon as a newer automatic scan arrives.
    const startup=s.publisherStartupFailure, observedAt=time(startup?.observedAt);
    const startupFailure=observedAt && (!at || Date.parse(observedAt)>Date.parse(at))
      && startup.job==='hours' && startup.publish==='skipped'
      && typeof startup.runId==='string' && /^[1-9]\d{0,19}$/.test(startup.runId)
      ? {observedAt,runId:startup.runId} : null;
    return {at,state,healthy,checked:feeds.length,discovery,intake,startupFailure,
      outcome:success.has(s.lastAutomaticOutcome) ? s.lastAutomaticOutcome : null};
  } catch { return null; }
}

export async function checkAll(config, { now = Date.now(), concurrency = 24, onProgress } = {}) {
  const sites = config.sites ?? [];
  const out = new Array(sites.length);
  const stopScan = new AbortController();
  const scanP = sites.some(s => s.domain === 'theminingminute.com')
    ? miningScan(now, AbortSignal.any([stopScan.signal, AbortSignal.timeout(4000)])) : null;
  const writtenP = fetchWritten();
  const exactP = watchReleases(sites.filter(s => !s.uptimeOnly),now,WRITTEN_URL,WRITTEN_KEY,get);
  let i = 0, completed = 0;
  const worker = async () => { while (i < sites.length) { const k = i++; out[k] = await checkSite(sites[k], { now, defaultEvery: config.defaultEveryMinutes, writtenP }).catch(e => ({ domain: sites[k].domain, light: 'red', up: false, problems: ['Checker error: ' + (e?.message ?? 'unknown')] })); onProgress?.(++completed,sites.length); } };
  await Promise.all(Array.from({ length: Math.min(concurrency, sites.length) }, worker));
  const written = await writtenP;
  const checks = await exactP;
  // A link to another monitored site's verified article is useful context,
  // but cannot satisfy this site's publishing target or count a second time.
  const destinations = new Map(out.filter(r => r.up && r.lastPost)
    .map(r => [postKey(r.lastPost.url), r.domain]));
  for (const r of out) if (r.relatedLinks) {
    const host = r.relatedLinks.map(url => destinations.get(url)).find(Boolean);
    if (host) r.problems.push('Featured article published on ' + host + '.');
    delete r.relatedLinks;
  }
  for(const r of out) if(r) scheduleFor(r,now);
  for (const [index, site] of sites.entries()) {
    if (site.uptimeOnly) continue;
    if (written) compareWritten(out[index], written[bare(site.domain)], now);
    applyChecks(out[index],checks);
    if (Number.isSafeInteger(site.driveSourceFiles)) {
      out[index].drive = { files: site.driveSourceFiles, checkedOn: site.driveCheckedOn, slot: site.driveSlotPT };
    }
  }
  const mining = out.find(r => r.domain === 'theminingminute.com');
  if (mining) {
    // Only use evidence that arrived during the sweep. Never hold up the board.
    mining.scan = await Promise.race([scanP, Promise.resolve(null)]);
    stopScan.abort();
    if (mining.scan?.startupFailure) {
      mining.problems.unshift('GitHub Actions failed before scanning. The publish job was skipped.');
    }
    const elapsed = miningClock(now);
    // Allow two publishing intervals of active desk time. Intake scans use their own clock.
    const interval = mining.everyMinutes || 30;
    const alertAfter = 2 * interval;
    Object.assign(mining,miningTarget(now,elapsed,mining.lastPost,interval));
    mining.target = 'One brief every '+interval+' minutes · 5 am ET to 4 pm PT daily · Yellow after '+alertAfter+' min without a brief, red after '+(2*alertAfter)+' min';
    if (mining.up && !mining.writtenNotLive && !mining.uptimeOnly) {
      if (elapsed === null) {
        mining.sleeping = true;
        mining.light = 'grey';
        mining.overdueMinutes = null;
        mining.target = 'Overnight break · resumes at 5 am ET';
      } else if (mining.ageMinutes != null) {
        const activeAge = Math.min(elapsed, mining.ageMinutes);
        mining.light = lightFor(activeAge, alertAfter, true);
        mining.overdueMinutes = Math.max(0, activeAge - alertAfter);
      }
    }
  }
  const count = l => out.filter(r => r.light === l).length;
  return {
    checkedAt: new Date(now).toISOString(),
    totals: { sites: out.length, up: out.filter(r => r.up).length, down: out.filter(r => !r.up).map(r => r.domain), green: count('green'), yellow: count('yellow'), progress: count('progress'), red: count('red'), grey: count('grey'), uptimeOnly: out.filter(r => r.uptimeOnly).length, writtenNotLive: out.filter(r => r.writtenNotLive).length, writtenSource: written ? 'ok' : 'unavailable',
      postsLast24h: out.reduce((n, r) => n + (r.postsLast24h ?? r.timedPostsLast24h ?? 0), 0),
      candidateHoldsLast24h: out.reduce((n, r) => n + (r.candidateHoldsLast24h || 0), 0),
      failuresLast24h: out.reduce((n, r) => n + (r.failuresLast24h || 0), 0),
      knownValue: out.reduce((n, r) => n + (typeof r.value === 'number' ? r.value : 0), 0) },
    sites: out,
  };
}
