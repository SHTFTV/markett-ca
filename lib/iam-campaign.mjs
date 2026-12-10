import { createHash } from 'node:crypto';
import plan from './iam-december-campaign.json' with { type: 'json' };

const origin = 'https://www.industryarmymarketing.com';
const rssUrl = origin + '/journal-rss';
const sitemapUrl = origin + '/journal-sitemap';
const first = Date.parse(plan.startsAt);
const interval = plan.cadenceMinutes * 60_000;
const size = plan.slugDigests.length;
const last = first + (size - 1) * interval;

function field(xml, tag) {
  return xml.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'))?.[1]?.trim() ?? '';
}

async function readXml(fetcher, url, root) {
  const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error('Discovery unavailable');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let xml = '';
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 2_000_000) {
        await reader.cancel();
        throw new Error('Discovery response exceeds limit');
      }
      xml += decoder.decode(value, { stream: true });
    }
    xml += decoder.decode();
  } finally {
    reader.releaseLock();
  }
  if (!xml.includes('<' + root) || !xml.includes('</' + root + '>')) {
    throw new Error('Malformed discovery response');
  }
  return xml;
}

function dueSlots(timestamp) {
  return Math.max(0, Math.min(size, Math.floor((timestamp - first) / interval) + 1));
}

export async function readIamCampaign({ fetcher = fetch, now = Date.now() } = {}) {
  const due = dueSlots(now);
  const schedule = {
    total: size,
    written: size,
    newImages: 0,
    cadenceMinutes: plan.cadenceMinutes,
    scheduleCheckedAt: plan.scheduleCheckedAt,
    lastScheduledAt: new Date(last).toISOString(),
    nextScheduledAt: due < size ? new Date(first + due * interval).toISOString() : null,
    due,
    scheduledRemaining: size - due,
    replenisher: { status: 'absent-at-last-inspection', checkedAt: plan.replenisherCheckedAt }
  };
  try {
    const [rss, sitemap] = await Promise.all([
      readXml(fetcher, rssUrl, 'rss'),
      readXml(fetcher, sitemapUrl, 'urlset')
    ]);
    const sitemapUrls = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]));
    const visible = new Map();
    for (const match of rss.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const url = field(match[1], 'link');
      const published = Date.parse(field(match[1], 'pubDate'));
      const index = (published - first) / interval;
      const slug = url.startsWith(origin + '/blog/') ? url.slice((origin + '/blog/').length) : '';
      if (!sitemapUrls.has(url) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
          !Number.isInteger(index) || index < 0 || index >= due ||
          createHash('sha256').update(slug).digest('hex') !== plan.slugDigests[index]) continue;
      visible.set(index, { url, publishedAt: new Date(published).toISOString() });
    }
    const settled = dueSlots(now - 120_000);
    const delayed = Array.from({ length: settled }, (_, index) => index + 1)
      .filter(slot => !visible.has(slot - 1));
    return {
      ...schedule,
      checkedAt: new Date(now).toISOString(),
      discovery: {
        status: 'available',
        confirmed: visible.size,
        delayedSlots: delayed,
        latest: visible.size ? visible.get(Math.max(...visible.keys())) : null,
        scope: 'Exact scheduled URLs present in both public RSS and sitemap'
      }
    };
  } catch {
    return {
      ...schedule,
      checkedAt: new Date(now).toISOString(),
      discovery: { status: 'unavailable', confirmed: null, delayedSlots: null, latest: null }
    };
  }
}
