import test from 'node:test';
import assert from 'node:assert/strict';
import { readIamCampaign } from './iam-campaign.mjs';

const origin = 'https://www.industryarmymarketing.com';
const first = origin + '/blog/service-area-evidence-audit-before-city-pages';
const second = origin + '/blog/what-counts-as-proof-in-a-contractor-case-study';
const bogus = origin + '/blog/an-unrelated-article';
const start = Date.parse('2026-12-10T01:12:00Z');
const step = 600_000;

function sources(items, sitemap, available = true) {
  const itemXml = items.map(([url, at]) =>
    '<item><link>' + url + '</link><pubDate>' + new Date(at).toUTCString() + '</pubDate></item>').join('');
  const mapXml = sitemap.map(url => '<url><loc>' + url + '</loc></url>').join('');
  return async url => !available ? new Response('', { status: 503 }) :
    new Response(url.endsWith('rss') ? '<rss>' + itemXml + '</rss>' : '<urlset>' + mapXml + '</urlset>');
}

test('counts only the exact due slot and slug in both discovery surfaces', async () => {
  const fetcher = sources([[first, start], [bogus, start], [second, start + step]], [first, second, bogus]);
  const result = await readIamCampaign({ fetcher, now: start + 4000 });
  assert.equal(result.total, 150);
  assert.equal(result.scheduledRemaining, 149);
  assert.equal(result.discovery.confirmed, 1);
  assert.equal(result.discovery.latest.url, first);
  assert.deepEqual(result.discovery.delayedSlots, []);
});

test('holds late-slot status for two minutes, then identifies missing scheduled articles', async () => {
  const fetcher = sources([[first, start], [second, start + step]], [first]);
  const waiting = await readIamCampaign({ fetcher, now: start + step + 119_000 });
  const overdue = await readIamCampaign({ fetcher, now: start + step + 120_000 });
  assert.deepEqual(waiting.discovery.delayedSlots, []);
  assert.deepEqual(overdue.discovery.delayedSlots, [2]);
  assert.equal(overdue.discovery.confirmed, 1);
});

test('an unavailable feed keeps observed publication unknown and preserves planned schedule', async () => {
  const result = await readIamCampaign({ fetcher: sources([], [], false), now: start + step * 149 });
  assert.equal(result.discovery.status, 'unavailable');
  assert.equal(result.discovery.confirmed, null);
  assert.equal(result.scheduledRemaining, 0);
  assert.equal(result.nextScheduledAt, null);
});
