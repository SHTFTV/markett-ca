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

import config from './lib/pulse-sites.json' with { type:'json' };
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const caterers = config.sites.find(s => s.domain === 'caterers.tv');
const caterersURL = 'https://caterers.tv/journal/example/';
const posting = (date, url = caterersURL) => '<script type="application/ld+json">'+JSON.stringify({
  '@type':'BlogPosting', headline:'A concession guide', datePublished:date, url
})+'</script>';
async function calendar(t, {
  date='2026-12-15', html=posting(date), clock=now, status=200, cadence=1440, feed='', marked=null
} = {}) {
  t.mock.method(global,'fetch',async url=>{
    const {hostname,pathname}=new URL(url);
    if(hostname.endsWith('.supabase.co')) return Response.json(marked ? [{domain:'caterers.tv',last_marked_at:marked,marked_7d:1}] : []);
    if(pathname==='/') return new Response('<article><a href="/journal/example/">A guide</a><time datetime="'+date+'"></time></article>',{status});
    if(pathname==='/feed.xml' && feed) return new Response('<rss>'+feed+'</rss>');
    if(pathname==='/sitemap.xml') return new Response('<url><loc>'+caterersURL+'</loc><lastmod>2026-12-15</lastmod></url>');
    if(url===caterersURL) return new Response(html);
    return new Response('',{status:404});
  });
  return checkAll({sites:[{...caterers,everyMinutes:cadence}]},{now:clock});
}
test('Pacific calendar applies only to the configured daily site and does not invent a timestamp',async t=>{
  assert.deepEqual(config.sites.filter(s=>s.dailyDateZone==='America/Los_Angeles').map(s=>s.domain),['caterers.tv']);
  const d=await calendar(t,{clock:Date.parse('2026-12-16T07:59:59Z')});
  const [r]=d.sites;
  assert.equal(r.light,'green');
  assert.equal(r.ageDays,0);
  assert.equal(r.lastPost.date,'2026-12-15');
  assert.equal(r.lastPost.at,null);
  assert.equal(r.ageMinutes,null);
  assert.equal(r.overdueMinutes,null);
  assert.equal(r.postsLast24h,null);
  assert.equal(d.totals.postsLast24h,0);
  for(const page of ['command-center.html','pulse.html']) {
    const script=readFileSync(new URL(page,import.meta.url),'utf8').split('<script>')[1].split('async function load(')[0];
    const fields={};
    runInNewContext(script+'\ndata=report; render();',{
      report:d, setInterval(){}, window:{}, localStorage:{getItem:()=>null},
      document:{addEventListener(){},querySelectorAll(){return []},getElementById:id=>fields[id]??={value:id==='show'?'all':'',options:[],querySelector:s=>s.startsWith('option')?{}:null}}
    });
    const view=fields.groups.innerHTML;
    assert.match(view,/2026-12-15 · Pacific date only/);
    assert.match(view,/Today/);
    assert.match(view,/Exact count unknown/);
    assert.doesNotMatch(view,/1970|never found|0 min|00:00|0<\/strong> live/);
  }
});
for(const [date,clock,days,light] of [
  ['2026-12-15','2026-12-16T08:00:00Z',1,'yellow'],
  ['2026-12-15','2026-12-17T08:00:00Z',2,'red'],
  ['2026-03-08','2026-03-09T07:00:00Z',1,'yellow'],
  ['2026-11-01','2026-11-02T07:59:59Z',0,'green']
]) test('calendar boundaries '+clock,async t=>{
  const {sites:[r]}=await calendar(t,{date,clock:Date.parse(clock)});
  assert.equal(r.ageDays,days);
  assert.equal(r.light,light);
});
for (const [reason,opts] of [
  ['a future day in Pacific time',{date:'2026-12-16'}],
  ['an impossible date',{date:'2026-02-29'}],
  ['a dateline only on another page',{html:posting('2026-12-15','https://caterers.tv/journal/different/')}],
  ['a sitemap, listing or feed day without article evidence',{html:'',feed:item(caterersURL,'2026-12-15')}]
]) test('ignore '+reason,async t=>{
  const {sites:[r]}=await calendar(t,opts);
  assert.equal(r.lastPost,null);
  assert.equal(r.light,'grey');
});
for(const [what,opts] of [
  ['article',{html:posting('2026-12-15')+'<meta property="article:published_time" content="'+stamp+'">'}],
  ['feed',{feed:item(caterersURL,stamp)}]
]) test('precise '+what+' time keeps minute grading',async t=>{
  const {sites:[r]}=await calendar(t,opts);
  assert.equal(r.lastPost.at,new Date(stamp).toISOString());
  assert.equal(r.ageMinutes,5);
  assert.equal(r.postsLast24h,1);
  assert.equal(r.ageDays,undefined);
});
test('calendar cannot override a real outage',async t=>{
  const {sites:[r]}=await calendar(t,{status:451});
  assert.equal(r.light,'red');
  assert.equal(r.httpStatus,451);
});
test('a newer writing claim still shows an older live calendar date as missing',async t=>{
  const {sites:[r]}=await calendar(t,{date:'2026-12-14',marked:stamp});
  assert.equal(r.light,'red');
  assert.equal(r.writtenNotLive,true);
  assert.match(r.problems[0],/2026-12-14/);
});
test('switching to an hourly cadence disables the daily calendar logic',async t=>{
  const {sites:[r]}=await calendar(t,{cadence:60});
  assert.equal(r.light,'red');
  assert.equal(r.ageDays,undefined);
});

for (const variant of ['verified', 'blank app shell', 'foreign feed', 'wrong date', 'redirected article']) {
  test('separate www evidence preserves the 451 outage · ' + variant, async t => {
    const origin = 'https://www.roofers.io', url = origin + '/blog/tests/';
    const datePublished = variant === 'wrong date' ? '2026-12-14T00:00:00Z' : stamp;
    const page = variant === 'blank app shell' ? '<div id="root"></div>' :
      '<script type="application/ld+json">' + JSON.stringify({'@type':'BlogPosting',url,datePublished,headline:'Guide'}) + '</script>';
    t.mock.method(global,'fetch', async href => {
      if (href.includes('.supabase.co')) return Response.json([]);
      if (href === 'https://roofers.io/') return new Response('',{status:451});
      if (href === origin+'/feed.xml') return new Response(item(variant === 'foreign feed' ? article : url));
      if (href === url) return {ok:true,status:200,url:variant === 'redirected article'?article:url,text:async()=>page};
      throw new Error('Unexpected request');
    });
    const {sites:[row]} = await checkAll({sites:[config.sites.find(s=>s.domain==='roofers.io')]},{now});
    assert.equal(row.light,'red');
    assert.equal(row.httpStatus,451);
    assert.equal(row.up,false);
    assert.equal(row.uptimeOnly,true);
    assert.equal(row.overdueMinutes,null);
    assert.equal(row.postsLast24h,variant==='verified'?1:0);
    assert.equal(row.lastPost?.url,variant==='verified'?url:undefined);
  });
}

import {inspectRelease,applyChecks,scheduleFor,expectedURL} from './lib/release-watch.mjs';
test('a different live story cannot hide a missing scheduled article',async()=>{
 const row={site:'videographers.io',slug:'second-shooters'};
 const r={domain:row.site,up:true,light:'green',lastPost:{url:'https://videographers.io/blog/other'},problems:[]};
 const item=await inspectRelease(row,async url=>({url,status:404}));
 applyChecks(r,{[row.site]:[item]});
 assert.equal(r.writtenNotLive,true);assert.equal(r.light,'red');
 assert.equal(item.url,'https://videographers.io/blog/second-shooters');
});
test('reject a homepage shell and distinguish inaccessible pages from missing ones',async()=>{
 const row={site:'plowinstallations.com',slug:'insurance'};
 assert.equal(expectedURL(row.site,'../admin'),null);
 for(const [status,canonical,result] of [[200,'/','missing'],[200,'/guides/insurance/','live'],[403,'/','unverified']]){
  const item=await inspectRelease(row,async url=>({url,status,text:'<link href="'+canonical+'" rel="canonical"><h1>Insurance</h1>'+ 'copy '.repeat(160)}));
  assert.equal(item.status,result);
 }
});
test('a generic PlowWow cover flags the live story without affecting delivery or cadence',async()=>{
 const domain='plowwow.com';
 const row={site:domain,slug:'multi-day-storm'};
 const story='<h1>Multi-day storm</h1>'+'copy '.repeat(160);
 for(const meta of [
  '<meta property="og:image" content="https://www.plowwow.com/images/wow-approved-crew.webp">',
  "<meta content='/blog-images/plowwow-winter-walkway.jpg?v=2' property='og:image' />"
 ]){
  let calls=0;
  const item=await inspectRelease(row,async url=>{
   calls++;
   return {url,status:200,text:'<link rel="canonical" href="'+url+'">'+meta+story};
  });
  assert.equal(calls,1);
  assert.equal(item.status,'live');
  const r={domain,light:'green',postsLast24h:1,writtenNotLive:false,problems:[]};
  applyChecks(r,{[domain]:[item]});
  assert.equal(r.releaseCheck.needsCover,true);
  assert.equal(r.releaseCheck.verified,1);
  assert.equal(r.releaseCheck.expected,1);
  assert.equal(r.postsLast24h,1);
  assert.equal(r.writtenNotLive,false);
  assert.equal(r.light,'green');
  assert.deepEqual(r.problems,['Live · needs a story-specific cover']);
 }
});
test('only verified PlowWow releases using known fallback image paths need cover review',async()=>{
 const fallback='/images/wow-approved-crew.webp';
 for(const [domain,src,status] of [
  ['plowwow.com','/blog-images/storm.jpg',200],
  ['plowwow.com','/blog-images/storm.jpg?ref='+fallback,200],
  ['plowwow.com',fallback,404],
  ['snowplow.tv',fallback,200]
 ]){
  const item=await inspectRelease({site:domain,slug:'storm'},async url=>({url,status,
   text:'<link rel="canonical" href="'+url+'"><meta property="og:image:alt" content="'+fallback+'">'+
    '<meta property="og:image" content="'+src+'"><h1>Storm</h1>'+'copy '.repeat(160)}));
  const r={domain,light:'green',problems:[]};
  applyChecks(r,{[domain]:[item]});
  assert.equal(item.status,status===404?'missing':'live');
  assert.ok(!r.releaseCheck.needsCover);
  assert.ok(!r.problems.some(p=>p.includes('cover')));
 }
});
test('Videographers uses the finished reserve and Pacific publication day while checking claimed URLs separately',async t=>{
 const site=config.sites.find(s=>s.domain==='videographers.io');
 const domain=site.domain;
 const at='2026-12-18T19:44:46Z';
 const clock=Date.parse('2026-12-18T22:00:00Z');
 const guide='https://videographers.io/blog/live-guide';
 const missing='https://videographers.io/blog/other-guide';
 let count=22, delivered=false;
 t.mock.method(global,'fetch',async url=>{
  const u=new URL(url);
  if(u.hostname.endsWith('.supabase.co')){
   if(u.pathname.endsWith('/posts'))return Response.json([{site:domain,slug:'other-guide',published_at:at}]);
   return Response.json([{domain,last_marked_at:at,marked_24h:1,queued_ahead:80}]);
  }
  if(u.pathname==='/')return new Response('<h1>Videographers</h1>');
  if(u.pathname==='/publishing-status.json')return Response.json({site:domain,updatedAt:at,remainingReserveGuides:count});
  if(u.pathname==='/feed.xml')return new Response('<rss><channel>'+item(guide,at)+'</channel></rss>');
  if(url===missing&&delivered)return new Response('<link rel="canonical" href="'+missing+'"><h1>Other guide</h1>'+'copy '.repeat(150));
  return new Response('',{status:404});
 });
 const check=async()=> (await checkAll({sites:[site]}, {now:clock})).sites[0];
 const row=await check();
 assert.equal(row.lastPost.url,guide);
 assert.equal(row.postsLast24h,1);
 assert.equal(row.stock.count,22);
 assert.equal(row.written.queued,80);
 assert.equal(row.everyMinutes,10080);
 assert.equal(row.dueDatePT,'2026-12-25');
 assert.equal(row.light,'red');
 assert.equal(row.releaseCheck.items[0].http,404);
 assert.match(row.problems[0],/Shared writer.*Missing article/);
 delivered=true;
 for(const [reserve,minutes,due] of [[40,10080,'2026-12-25'],[41,1440,'2026-12-19'],[null,10080,'2026-12-25']]){
  count=reserve;
  const r=await check();
  assert.equal(r.everyMinutes,minutes);
  assert.equal(r.dueDatePT,due);
  assert.equal(r.light,'green');
  assert.equal(r.releaseCheck.verified,1);
  if(reserve===null)assert.match(r.target,/unconfirmed/);
 }
});
test('Videographers counts calendar dates across the Pacific midnight boundary',()=>{
 const r={domain:'videographers.io',up:true,everyMinutes:10080,stock:{count:41,reserve:true},lastPost:{at:'2026-12-19T07:40:00Z'}};
 scheduleFor(r,Date.parse('2026-12-20T07:59:59Z'));
 assert.equal(r.dueDatePT,'2026-12-19');
 assert.equal(r.light,'green');
 scheduleFor(r,Date.parse('2026-12-20T08:00:00Z'));
 assert.equal(r.light,'yellow');
 scheduleFor(r,Date.parse('2026-12-21T08:00:00Z'));
 assert.equal(r.light,'red');
});
test('weekly targets span a Pacific DST change and do not expire before the due day ends',()=>{
 const r={everyMinutes:10080,up:true,lastPost:{date:'2026-03-04'}};
 scheduleFor(r,Date.parse('2026-03-12T06:55Z'));assert.equal(r.light,'green');assert.equal(r.dueDatePT,'2026-03-11');
 scheduleFor(r,Date.parse('2026-03-12T07:00Z'));assert.equal(r.light,'yellow');
});
test('wedding editions use the Pacific day and do not alarm overnight',()=>{
 const r={editionHoursPT:[7,13,19],postsTodayPT:3,up:true,lastPost:{},everyMinutes:480};
 scheduleFor(r,Date.parse('2026-12-17T05:00Z'));assert.equal(r.light,'green');assert.match(r.nextTarget,/2026-12-17 07:00/);
 r.postsTodayPT=1;scheduleFor(r,Date.parse('2026-12-17T05:00Z'));assert.equal(r.light,'red');
});

test('separate property holds, resolved records and genuine faults', async () => {
  const {fromReceipts} = await import('./lib/pulse-check.mjs');
  const row = {id:'loveourlistings.com:hold:123',status:'failed',checkedAt:stamp,sourceUrl:'https://example.org/house',title:'Photo review'};
  const {holds,failed} = fromReceipts({events:[row,{...row,resolvedAt:stamp},{...row,sourceUrl:null,title:'Writer unavailable'},{...row,id:'failed:42:slug'}]}, 'loveourlistings.com',now);
  assert.equal(holds.length,1);
  assert.equal(failed.length,2);
});

test('daily sites keep missing release warnings independent of the 24-hour deadline',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {sites}=JSON.parse(await readFile(new URL('./lib/pulse-sites.json',import.meta.url)));
 const {applyChecks}=await import('./lib/release-watch.mjs');
 for(const domain of ['plowwow.com','snowplow.tv','snowremoval.tv','snowremovalmarketing.com','plowinstallations.com']){
  const site=sites.find(s=>s.domain===domain);
  assert.equal(site.everyMinutes,1440);
  assert.equal(site.target,'One article daily');
  const r={...site,up:true,light:'green',lastPost:{at:stamp},problems:[],overdueMinutes:0};
  scheduleFor(r,now);
  applyChecks(r,{[domain]:[{status:'missing'}]});
  assert.equal(r.light,'red');
  assert.equal(r.overdueMinutes,0);
  assert.equal(r.writtenNotLive,true);
  assert.match(r.nextTarget,/^On schedule/);
  scheduleFor(r,now+86400000);
  assert.match(r.nextTarget,/^Daily post overdue/);
 }
});

const miningSite = config.sites.find(s => s.domain === 'theminingminute.com');
test('Mining Minute targets 30 minutes and warns only after 60 and 120 active minutes',async t=>{
 const {domain}=miningSite;
 const desk={sites:[miningSite]};
 assert.equal(miningSite.everyMinutes,30);
 assert.match(miningSite.target,/every 30 minutes/);
 let online=true;
 t.mock.method(global,'fetch',async url=>{
  const u=new URL(url);
  if(u.hostname.endsWith('.supabase.co'))return Response.json([]);
  if(!online)return new Response('',{status:503});
  if(u.pathname==='/')return new Response('<h1>The Mining Minute</h1>');
  if(u.pathname==='/feed.xml')return new Response('<rss><channel>'+item('https://'+domain+'/article/brief','2026-12-17T17:00:00Z')+'</channel></rss>');
  return new Response('',{status:404});
 });
 const at=async minutes=>(await checkAll(desk,{now:Date.parse('2026-12-17T17:00:00Z')+minutes*60000})).sites[0];
 for(const [age,light] of [[30,'green'],[38,'green'],[60,'green'],[61,'yellow'],[120,'yellow'],[121,'red'],[420,'grey'],[1035,'green']]){
  const row=await at(age);
  assert.equal(row.light,light,'age '+age);
  assert.equal(row.everyMinutes,30);
  if (age===30) assert.equal(row.nextTargetAt,'2026-12-17T17:30:00.000Z');
  if (age===1035) assert.equal(row.nextTargetAt,'2026-12-18T10:30:00.000Z');
  if(age===420) {
   assert.match(row.target,/Overnight break/);
   assert.equal(row.nextOpenAt,'2026-12-18T10:00:00.000Z');
   assert.match(row.nextTarget,/05:00 ET/);
   assert.equal(row.overdueMinutes,null);
  } else {
   assert.equal(row.target,miningSite.target+' · Yellow after 60 min without a brief, red after 120 min');
   assert.equal(row.overdueMinutes,age>=1035?0:Math.max(0,age-60));
  }
 }
 online=false;
 assert.equal((await at(15)).light,'red');
});

const scanNow=Date.parse('2026-12-17T20:50:00Z');
const scanAt='2026-12-17T20:46:49.393000+00:00';
const scanStatus={
 lastAutomaticRunAt:scanAt,lastAutomaticOutcome:'nothing-new',lastRunAt:scanAt,status:'nothing-new',
 sourceHealth:[{id:'test',status:'ok',fetchedAt:scanAt}],collectionHealth:{status:'healthy'},
 discovery:{lastScanAt:scanAt,checked:7,healthy:6,newItems:3,ready:0,privateText:'do not expose'}
};
const miningFeedHold={
 site:miningSite.domain,id:'source-hold:gold-x2-official',status:'failed',checkedAt:scanAt,
 sourceUrl:'https://goldx2.com/feed/',reason:'HTTP 403',title:'One source unavailable',
 runUrl:'https://github.com/SHTFTV/theminingminute.com/actions/runs/50527273302'
};
const miningIntake={asOf:scanAt,pending:5,heldForReview:2,awaitingVerification:1,readyToPublish:null};
function miningFixture(t,receipts=null){
 const {domain}=miningSite;
 let read;
 t.mock.method(global,'fetch',async(url,options)=>{
   const u=new URL(url);
   if(u.hostname.endsWith('.supabase.co'))return Response.json([]);
   if(u.pathname==='/publishing-status.json')return read(options);
   if(u.pathname==='/publication-results.json'&&receipts)return Response.json(receipts);
   if(u.pathname==='/')return new Response('<h1>The Mining Minute</h1>');
   if(u.pathname==='/feed.xml')return new Response('<rss><channel>'+item('https://'+domain+'/article/brief','2026-12-17T18:47:49Z')+'</channel></rss>');
   return new Response('',{status:404});
 });
 return async (overrides={},now=scanNow)=>{
   read=typeof overrides==='function'?overrides:()=>Response.json({...scanStatus,...overrides});
   return checkAll({sites:[miningSite]},{now});
 };
}
test('Mining scan evidence is independent of article freshness, manual runs, and held candidates',async t=>{
 const run=miningFixture(t);
 const [row]=(await run()).sites;
 assert.equal(row.scan.state,'active');
 assert.equal(row.scan.healthy,1);
 assert.equal(row.scan.discovery.ready,0);
 assert.doesNotMatch(JSON.stringify(row.scan),/do not expose/);
 assert.equal(row.lastPost.url,'https://theminingminute.com/article/brief');
 assert.equal(row.light,'red');
 assert.equal(row.postsLast24h,1);
 for(const [patch,want] of [
  [{lastAutomaticOutcome:'items-skipped',status:'items-skipped'},'active'],
  [{lastAutomaticRunAt:'2026-12-17T20:30:00Z'},'active'],
  [{lastAutomaticRunAt:'2026-12-17T20:29:59Z',lastRunAt:scanAt},'late'],
  [{lastAutomaticRunAt:'2026-12-17T20:55:00Z'},'unknown'],
  [{lastAutomaticRunAt:null},'unknown'],
  [{status:'all-sources-failed'},'failed'],
  [{lastAutomaticOutcome:'generation-failed'},'failed'],
  [{sourceHealth:[]},'unknown'],
  [{sourceHealth:[{status:'ok',fetchedAt:'2026-12-17T17:00:00Z'}]},'unknown'],
  [{sourceHealth:[...scanStatus.sourceHealth,{status:'error',fetchedAt:scanAt}]},'partial']
 ])assert.equal((await run(patch)).sites[0].scan.state,want,JSON.stringify(patch));
});
test('A blocked or malformed scan endpoint never holds up a sweep or changes the light',async t=>{
 const run=miningFixture(t);
 let signal;
 const [row]=(await run(options=>{signal=options.signal;return new Promise(()=>{});})).sites;
 assert.equal(signal.aborted,true);
 assert.equal(row.scan,null);
 assert.equal(row.light,'red');
 assert.equal((await run(()=>new Response('not JSON'))).sites[0].scan,null);
});
test('The scan button opens accessible, time-limited source details without hiding the post warning',async t=>{
 const report=await miningFixture(t,{events:[miningFeedHold]})({intakeSummary:miningIntake});
 const script=readFileSync(new URL('command-center.html',import.meta.url),'utf8').split('<script>')[1].split('async function load(')[0];
 const fields={},events={};
 const ctx={report,Date:class extends Date{static now(){return scanNow}},window:{},setInterval(){},localStorage:{getItem:()=>null},
   document:{addEventListener:(k,f)=>{events[k]=f},querySelectorAll(){return []},getElementById:id=>fields[id]??={
     value:id==='show'?'all':'',options:[],showModal(){this.open=true},querySelector:s=>s.startsWith('option')?{}:null}}};
 runInNewContext(script+'\ndisplay(report);',ctx);
 assert.match(fields.groups.innerHTML,/aria-haspopup="dialog".*?Scanning/);
 assert.match(fields.groups.innerHTML,/Last scan 3 min ago/);
 assert.match(fields.groups.innerHTML,/5 pending/);
 assert.match(fields.groups.innerHTML,/1 unavailable feed/);
 assert.match(fields.groups.innerHTML,/Source unavailable · gold-x2-official · HTTP 403/);
 assert.match(fields.groups.innerHTML,/actions\/runs\/50527273302/);
 assert.doesNotMatch(fields.groups.innerHTML,/failed attempt|Last failure|1 failed/);
 assert.match(fields.groups.innerHTML,/every 30 min/);
 assert.match(fields.groups.innerHTML,/Needs attention now/);
 events.click({target:{dataset:{domain:'theminingminute.com'}}});
 assert.ok(fields.drawer.open);
 assert.match(fields.fields.innerHTML,/Web sources responding<b>6 of 7/);
 assert.match(fields.fields.innerHTML,/Queued for review at that scan<b>0/);
 assert.match(fields.fields.innerHTML,/Pending candidates<b>5/);
 assert.match(fields.fields.innerHTML,/Held for editorial review<b>2/);
 assert.match(fields.fields.innerHTML,/Finished stock<b>Not confirmed/);
 assert.match(fields.fields.innerHTML,/Failures · 24h<b>0/);
 assert.match(fields.fields.innerHTML,/Next target<b>Target was/);
 const view=ctx.scanView, row=report.sites[0];
 assert.equal(view(row,scanNow+21*60000).label,'Scan delayed');
 const blocked={...row,scan:{...row.scan,startupFailure:{runId:'123',observedAt:scanAt}},lastPost:{trigger:'Manual'}};
 assert.equal(view(blocked).label,'Publisher blocked');
 assert.match(view(blocked).fields['Publisher startup'],/123 failed before/);
 assert.equal(view(blocked).fields['Last post method'],'Manual publication');
 assert.equal(view({...blocked,sleeping:true}).label,'Overnight break');
 assert.equal(view({...row,sleeping:true}).label,'Overnight break');
 assert.equal(view({...row,scan:null}).label,'Scan unconfirmed');
 assert.equal(view({...row,up:false}).label,'Site down');
});

test('live Weddings configuration tracks three Pacific editions and a missing URL stays red',()=>{
 const site=config.sites.find(s=>s.domain==='weddings.io');
 assert.deepEqual(site.editionHoursPT,[7,13,19]);
 assert.equal(site.everyMinutes,480);
 const row={...site,up:true,lastPost:{at:'2026-12-17T15:06:08Z'},postsTodayPT:1,problems:[]};
 scheduleFor(row,Date.parse('2026-12-17T18:23Z'));
 assert.match(row.nextTarget,/1 \/ 3 today .*13:00 PT/);
 assert.equal(row.light,'green');
 applyChecks(row,{'weddings.io':[{status:'missing',http:404}]});
 assert.equal(row.light,'red');
 assert.equal(row.writtenNotLive,true);
 assert.equal(row.releaseCheck.verified,0);
});
test('Mining Minute monitoring alerts stay visible without counting as failed articles',async()=>{
 const {fromReceipts}=await import('./lib/pulse-check.mjs');
 const event={status:'failed',checkedAt:stamp,title:'Heartbeat late',id:'role-alert:visual'};
 const {failed,alerts}=fromReceipts({events:[event,{...event,resolvedAt:stamp},{...event,testOnly:true},{...event,id:'failed:777'}]},'theminingminute.com',now);
 assert.equal(alerts.length,1);
 assert.equal(failed.length,1);
});

test('wire headlines show activity without counting as original posts',async t=>{
 const domain='pressrelease.ltd';
 const row={source:'TMX Newsfile',publishedAt:stamp,title:'Company announcement',link:'https://www.newsfilecorp.com/release/1234/Release'};
 t.mock.method(global,'fetch',async url=>{
  const u=new URL(url);
  if(u.hostname.endsWith('.supabase.co'))return Response.json([]);
  if(u.pathname==='/')return new Response('<h1>Wire</h1>');
  if(u.pathname==='/api/articles')return Response.json({articles:[row,row,{...row,link:'https://example.org/release/1234/Fake'}]});
  return new Response('',{status:404});
 });
 const {sites:[r],totals}=await checkAll({sites:[{domain,everyMinutes:1440}]},{now});
 assert.equal(r.wireLast24h,1);
 assert.equal(r.lastPost.url,row.link);
 assert.equal(totals.postsLast24h,0);
 assert.equal(r.light,'green');
});

const reviewTime = Date.parse('2026-12-18T18:42:00Z');
const weekly = domain => ({domain, everyMinutes:10080});
const schema = (url, date = '2026-12-17') => '<script type="application/ld+json">' +
  JSON.stringify({'@graph':[{'@type':'Article',headline:'Verified article',url,datePublished:date}]}) + '</script>';
async function sweep(t, pages, domains = ['example.com']) {
  const calls = [];
  t.mock.method(global, 'fetch', async href => {
    const u = new URL(href);
    if (u.hostname.endsWith('.supabase.co')) return Response.json([]);
    calls.push(u.href);
    const page = pages[u.href] ?? pages[u.pathname] ?? (u.pathname==='/' ? '<main>Home</main>' : null);
    if (page == null) return new Response('',{status:404});
    const res = new Response(page.text ?? page);
    Object.defineProperty(res, 'url', {value: page.redirect ?? u.href});
    return res;
  });
  const report = await checkAll({sites:domains.map(weekly)}, {now:reviewTime});
  return {...report,calls};
}

test('undated RSS and journal links resolve to the same dated article without inventing midnight',async t=>{
  const path='/articles/walk-in-closet-island/', url='https://customclosets.io'+path;
  const {sites:[row],calls}=await sweep(t,{
    '/':'<link type="application/rss+xml" href="/guides-feed.xml"><a href="/journal">Journal</a>',
    '/guides-feed.xml':'<item><link>'+url+'</link></item>',
    '/journal':'<a href="'+path+'">Island</a>',
    '/sitemap.xml':'<url><loc>'+url+'</loc></url>',
    [path]:schema(url)
  },['customclosets.io']);
  assert.equal(calls.filter(u=>u===url).length,1);
  assert.equal(row.lastPost.date,'2026-12-17');
  assert.equal(row.lastPost.at,null);
  assert.equal(row.light,'green');
  assert.equal(row.dueDatePT,'2026-12-24');
  assert.equal(row.postsLast24h,null);
  assert.equal(row.timedPostsLast24h,0);
});

test('article timestamps work without a dated index or a sitemap lastmod',async t=>{
  const path='/blog/real-guide', base='https://example.com';
  const {sites:[r]}=await sweep(t,{
    '/sitemap.xml':'<url><loc>'+base+path+'</loc></url>',
    [path]:'<meta content="2026-12-18T16:00:00Z" property="article:published_time"><title>Guide</title>'
  });
  assert.equal(r.lastPost.title,'Guide');
  assert.equal(r.lastPost.at,'2026-12-18T16:00:00.000Z');
  assert.equal(r.postsLast24h,1);
});

test('article bylines can establish older live posts, while drafts and modified dates do not count',async t=>{
  const {sites:[r],calls}=await sweep(t,{
    '/':'<a href="/guides/fire/">Read</a><a href="/guides/draft/work/">Preview</a><a href="/guides/service/">Info</a>',
    '/guides/fire/':'<article><h1>Fire</h1><p>Published November 11, 2026 · Editorial desk</p></article>',
    '/guides/service/':'<article><h1>Service</h1><p>Updated December 18, 2026</p></article>'
  });
  assert.equal(r.lastPost.date,'2026-11-11');
  assert.equal(r.postsLast24h,0);
  assert.equal(r.light,'red');
  assert.ok(!calls.some(url=>url.includes('/draft/')));
});

test('only an article on the right host and path can establish publication',async t=>{
  const other='https://example.com/blog/other';
  const {sites:[r]}=await sweep(t,{
    '/':'<a href="/blog">Blog</a>',
    '/blog':['shell','canonical','redirect','future','impossible'].map(x=>'<a href="/blog/'+x+'">Read</a>').join(''),
    '/blog/shell':schema(other),
    '/blog/canonical':'<link rel="canonical" href="https://other.test/blog/canonical">'+schema('/blog/canonical'),
    '/blog/redirect':{redirect:'https://example.com/',text:schema('https://example.com/')},
    '/blog/future':schema('/blog/future','2026-12-22'),
    '/blog/impossible':schema('/blog/impossible','2026-11-31')
  });
  assert.equal(r.lastPost,null);
  assert.equal(r.postsLast24h,null);
  assert.match(r.problems.join(' '),/Article links found/);
});

test('only the publisher gets credit for a project linked on another monitored domain',async t=>{
  const url='https://lsfence.ca/projects/fence/';
  const {sites:[referrer,owner],calls}=await sweep(t,{
    'https://steelfencing.ca/':'<a href="'+url+'">See the project</a>',
    'https://lsfence.ca/':'<a href="/projects/fence/">Project</a>',
    [url]:schema(url)
  },['steelfencing.ca','lsfence.ca']);
  assert.equal(referrer.lastPost,null);
  assert.equal(referrer.light,'grey');
  assert.equal(referrer.relatedLinks,undefined);
  assert.match(referrer.problems.join(' '),/published on lsfence\.ca/);
  assert.equal(owner.lastPost.date,'2026-12-17');
  assert.equal(calls.filter(x=>x===url).length,1);
});

test('discovery is bounded and missing evidence does not render as zero live', async t=>{
  const report=await sweep(t,{'/':Array.from({length:20},(_,i)=>'<a href="/guides/g'+i+'">Guide</a>').join('')});
  assert.equal(report.calls.filter(url=>url.includes('/guides/')).length,5);
  for(const page of ['command-center.html','pulse.html']){
    const script=readFileSync(new URL(page,import.meta.url),'utf8').split('<script>')[1].split('async function load(')[0];
    const fields={};
    runInNewContext(script+'\ndata=report;render();',{
      report,setInterval(){},window:{},localStorage:{getItem:()=>null},
      document:{addEventListener(){},querySelectorAll(){return []},getElementById:id=>fields[id]??={value:id==='show'?'all':'',options:[],querySelector:s=>s.startsWith('option')?{}:null}}
    });
    assert.match(fields.groups.innerHTML,/Unconfirmed/);
    assert.doesNotMatch(fields.groups.innerHTML,/never found|0<\/strong> live/);
  }
});

test('an off-domain sitemap explains the gap without fetching or claiming its articles',async t=>{
  const {sites:[row],calls}=await sweep(t,{
    '/sitemap.xml':'<url><loc>https://weddings.io/blog/11-years</loc></url>'+
      '<url><loc>https://shaadi.ltd/blog/draft/test</loc><lastmod>2026-12-17</lastmod></url>'
  },['shaadi.ltd']);
  assert.equal(row.lastPost,null);
  assert.ok(row.problems.some(p=>p.includes('weddings.io')));
  assert.ok(!calls.some(u=>u.includes('/blog/11-years')||u.includes('/draft/')));
});

for (const status of [200, 503]) test('MarkEtt monitors uptime without a publishing target · HTTP '+status, async t=>{
  const site = config.sites.find(s => s.domain==='markett.ca');
  assert.equal(site.everyMinutes,null);
  const requests=[];
  t.mock.method(global,'fetch',async href=>{
    const url=new URL(href);
    if(url.hostname.endsWith('.supabase.co'))return Response.json([
      {domain:'markett.ca',last_marked_at:'2026-12-18T14:00:00Z',marked_24h:2}
    ]);
    requests.push(href);
    return new Response('<h1>Command Centre</h1>', {status});
  });
  const report=await checkAll({sites:[site]}, {now:reviewTime});
  const [r]=report.sites;
  assert.deepEqual(requests,['https://markett.ca/']);
  assert.equal(r.uptimeOnly,true);
  assert.equal(r.light,status===200?'green':'red');
  assert.equal(r.nextTarget,undefined);
  assert.equal(r.writtenNotLive,undefined);
  assert.equal(r.postsLast24h,null);
  assert.equal(report.totals.uptimeOnly,1);
  assert.equal(report.totals.grey,0);
  assert.equal(report.totals.down.length,status===200?0:1);
  for(const page of ['command-center.html','pulse.html']){
    const script=readFileSync(new URL(page,import.meta.url),'utf8').split('<script>')[1].split('async function load(')[0];
    const fields={};
    runInNewContext(script+'\ndata=report;render();',{
      report,setInterval(){},window:{},localStorage:{getItem:()=>null},
      document:{addEventListener(){},querySelectorAll(){return []},getElementById:id=>fields[id]??={value:id==='show'?'all':'',options:[],querySelector:s=>s.startsWith('option')?{}:null}}
    });
    assert.match(fields.groups.innerHTML,/Uptime only · No posts scheduled/);
    assert.doesNotMatch(fields.groups.innerHTML,/Unconfirmed|No verified date|every 7 days|Can't confirm posts/);
    if(status===503)assert.match(fields.groups.innerHTML,/DOWN/);
  }
});

test('SHTF watch activity uses original upload dates and stays out of article totals',async t=>{
 const site=config.sites.find(s=>s.domain==='shtf.tv');
 const link='https://shtf.tv/watch/public-video';
 t.mock.method(global,'fetch',async url=>{
  const u=new URL(url);
  if(u.hostname.endsWith('.supabase.co'))return Response.json([]);
  if(u.pathname==='/')return new Response('<h1>SHTF.tv</h1>');
  if(u.pathname==='/feed.xml')return new Response(item(link)+item(link)+item('https://other.test/watch/no'));
  return new Response('',{status:404});
 });
 const {sites:[r],totals}=await checkAll({sites:[site]},{now});
 assert.equal(r.videosLast24h,1);
 assert.equal(r.lastPost.url,link);
 assert.equal(totals.postsLast24h,0);
 assert.equal(r.light,'green');
 const later=await checkAll({sites:[site]},{now:now+48*3600000});
 assert.notEqual(later.sites[0].light,'green');
});

test('Mining source holds remain visible without displacing a real publishing failure or delaying other sites',async t=>{
 const failure={...miningFeedHold,id:'failed:888',title:'All sources failed'};
 const events=[miningFeedHold,{...miningFeedHold,id:'source-hold:retired',checkedAt:'2026-12-16T20:49Z'},{...miningFeedHold,resolvedAt:scanAt},{...miningFeedHold,testOnly:true},failure];
 const {sites:[row],totals}=await miningFixture(t,{events})();
 assert.equal(row.sourceHolds.length,1);
 assert.equal(row.sourceHolds[0].http,'HTTP 403');
 assert.equal(row.failuresLast24h,1);
 assert.equal(totals.failuresLast24h,1);
 assert.equal(row.lastFailure.title,failure.title);
 assert.ok(row.problems.some(x=>x.includes('1 failed attempt to publish')));
 const {fromReceipts}=await import('./lib/pulse-check.mjs');
 assert.equal(fromReceipts({events:[miningFeedHold]},'example.com',scanNow).failed.length,1);
 const malicious=fromReceipts({events:[{...miningFeedHold,reason:'<script>',runUrl:'https://bad.example'}]},miningSite.domain,scanNow);
 assert.equal(malicious.sourceHolds[0].run,null);
 assert.equal(malicious.sourceHolds[0].http,null);
});

test('Mining queue snapshots and receipts remain unknown when missing, malformed or future dated',async t=>{
 const run=miningFixture(t);
 for(const q of [null,{...miningIntake,asOf:'2026-12-18T01:00Z'},{...miningIntake,pending:-1},{...miningIntake,heldForReview:'0'}]){
   const {sites:[row]}=await run({intakeSummary:q});
   assert.equal(row.scan.intake,null);
   assert.equal(row.failuresLast24h,null);
 }
 const {sites:[row]}=await run({intakeSummary:{...miningIntake,pending:0,extra:'private'}});
 assert.equal(row.scan.intake.pending,0);
 assert.equal(row.scan.intake.readyToPublish,null);
 assert.equal(row.scan.intake.extra,undefined);
});

test('Mining next target skips the closing bell, and 5 am ET follows the US daylight-saving change',async t=>{
 const run=miningFixture(t);
 for(const [now,opening] of [
   ['2027-03-14T00:00:00Z','2027-03-14T09:00:00.000Z'],
   ['2027-03-14T07:15:00Z','2027-03-14T09:00:00.000Z'],
   ['2027-11-07T06:15:00Z','2027-11-07T10:00:00.000Z']
 ]){
   const {sites:[row]}=await run({},Date.parse(now));
   assert.equal(row.nextOpenAt,opening);
   assert.equal(row.sleeping,true);
 }
});

test('A pre-scan GitHub failure stays distinct from the last scan and expires when scanning resumes',async t=>{
 const run=miningFixture(t,{events:[]});
 const obs={job:'hours',publish:'skipped',runId:'50538483868',observedAt:'2026-12-17T20:48:00Z',privateData:'omit'};
 const {sites:[row]}=await run({publisherStartupFailure:obs});
 assert.deepEqual(row.scan.startupFailure,{runId:obs.runId,observedAt:'2026-12-17T20:48:00.000Z'});
 assert.equal(row.scan.at,new Date(scanAt).toISOString());
 assert.equal(row.failuresLast24h,0);
 assert.match(row.problems[0],/failed before scanning/);
 for (const change of [{observedAt:scanAt},{observedAt:'2026-12-17T21:00:00Z'},{publish:'completed'},{runId:'<invalid>'}]){
   assert.equal((await run({publisherStartupFailure:{...obs,...change}})).sites[0].scan.startupFailure,null);
 }
 const resumed=await run({publisherStartupFailure:obs,lastAutomaticRunAt:'2026-12-17T20:49:00Z'});
 assert.equal(resumed.sites[0].scan.startupFailure,null);
});
