import test from 'node:test';
import assert from 'node:assert/strict';
import { checkAll, fromListing } from './lib/pulse-check.mjs';

const now = Date.parse('2026-12-16T00:20:00Z');
const stamp = '2026-12-16T00:15:13Z';
const host = 'example.com';
const article = 'https://www.example.com/blog/real-guide';
const item = (url, at = stamp) => '<item><title>Guide</title><link>'+url+'</link><pubDate>'+at+'</pubDate></item>';
async function fixture(t, { claim = '2026-12-12T14:00:00Z', home = '', feed = '', status = 200, cadence = null, receipt } = {}) {
  const calls = [];
  t.mock.method(global, 'fetch', async url => {
    const u = new URL(url);
    if (u.hostname.endsWith('.supabase.co')) return Response.json(claim ? [{domain:host,last_marked_at:claim,marked_7d:4,held_total:4}] : []);
    calls.push(u.pathname);
    if (u.pathname === '/') return new Response(home, {status});
    if (u.pathname === '/feed.xml') return new Response('<rss><channel>'+feed+'</channel></rss>');
    if (u.pathname === '/publication-results.json' && receipt) return Response.json(receipt);
    return new Response('', {status:404});
  });
  const {sites:[row]} = await checkAll({sites:[{domain:host, everyMinutes:cadence}]}, {now});
  return {row,calls};
}
test('publishing claim on an unscheduled site requires a public check',async t=>{
  const {row}=await fixture(t,{feed:item(article)});
  assert.equal(row.light,'green');
  assert.equal(row.lastPost.url,article);
  assert.equal(row.everyMinutes,null);
  assert.equal(row.uptimeOnly,true);
  assert.equal(row.written.last7d,4);
  assert.equal(row.writtenNotLive,false);
});
test('foreign, blank and future feed links do not prove a release',async t=>{
  const {row}=await fixture(t,{feed:item('https://other.test/example')+item('')+item(article,'2026-12-17T00:00:00Z')});
  assert.equal(row.lastPost,null);
  assert.equal(row.light,'red');
  assert.ok(row.writtenNotLive);
});
test('older live content keeps a newer missing release red',async t=>{
  const {row}=await fixture(t,{feed:item(article,'2026-12-09T13:30:00Z')});
  assert.ok(row.lastPost);
  assert.equal(row.light,'red');
  assert.equal(row.postsLast24h,0);
});
test('down hosts remain red even with a publish claim',async t=>{
  const {row,calls}=await fixture(t,{status:451,feed:item(article)});
  assert.deepEqual(calls,['/']);
  assert.equal(row.light,'red');
  assert.equal(row.httpStatus,451);
});
test('no publishing claim, no extra crawl',async t=>{
  const {row,calls}=await fixture(t,{claim:null});
  assert.deepEqual(calls,['/']);
  assert.equal(row.light,'green');
  assert.equal(row.lastPost,null);
});
test('same post across receipt, feed, and listing counts once, distinct query posts survive',async t=>{
  const {row}=await fixture(t,{cadence:1440,
    feed:item(article)+item(article+'?id=2')+item(article+'?id=3'),
    home:'<article><a href="/blog/real-guide/"></a><time datetime="2026-12-16T00:19:00Z"></time></article>',
    receipt:{events:[{url:article+'/#story',status:'done',publishedAt:stamp,authoringMode:'manual-editorial'}]}});
  assert.equal(row.postsLast24h,3);
  assert.equal(row.lastPost.at,new Date(stamp).toISOString());
  assert.equal(row.lastPost.trigger,'Manual');
});
test('journal overview time cannot date a service page',()=>{
  const html='<a href="/services/washing">Wash</a><p class="latest-content-date">Latest article: <time dateTime="2026-12-16"></time></p>';
  assert.deepEqual(fromListing(html,'https://example.com/',host,now),[]);
});
test('a timed out home is still red and does not retry or claim a post',async t=>{
  const calls=[];
  t.mock.method(global,'fetch',async url=>{
    const path=new URL(url);
    if (path.hostname.endsWith('.supabase.co')) return Response.json([]);
    calls.push(path.pathname);
    throw new DOMException('Timed out','TimeoutError');
  });
  const {sites:[row]}=await checkAll({sites:[{domain:host,everyMinutes:null}]},{now});
  assert.deepEqual(calls,['/']);
  assert.equal(row.light,'red');
  assert.equal(row.lastPost,null);
  assert.deepEqual(row.problems,['Homepage timed out after 10 seconds']);
});
