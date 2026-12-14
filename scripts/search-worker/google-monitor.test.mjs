import test from 'node:test';
import assert from 'node:assert/strict';
import {googlePass} from './google-monitor.mjs';
import {withGoogleMonitor, googleStatus, readGoogleMonitor} from '../../lib/google-monitor.mjs';
const now=Date.now(),clock=()=>now;
const domains=['a.example','b.example','c.example','d.example','treatments.tv'];
const primary='https://www.a.example/';
const env={GOOGLE_REFRESH_TOKEN:'demo-refresh',GOOGLE_CLIENT_ID:'demo-id',GOOGLE_CLIENT_SECRET:'demo-secret'};
const rows=['sc-domain:a.example',primary,'http://b.example/','https://b.example/private-folder/','sc-domain:off-list.example','sc-domain:treatments.tv','sc-creator-profile:example','https://c.example/']
 .map((siteUrl,i)=>({siteUrl,permissionLevel:i===7?'siteUnverifiedUser':i===2?'siteRestrictedUser':'siteOwner'}));
const inventory={siteEntry:rows};
const success={sitemap:[{path:'https://private.example/secret',errors:'0',warnings:'0',isPending:false,lastDownloaded:'2026-09-19T10:00:00Z'}]};
function mock(siteData=inventory,maps=()=>Response.json(success)){
 const calls=[];
 const fetcher=async(url,o)=>{
   calls.push(url);
   if(url.includes('oauth2.googleapis.com')) return Response.json({access_token:'private-access'});
   assert.equal(o.headers.Authorization,'Bearer private-access');
   assert.ok(!o.method || o.method==='GET');
   return url.endsWith('/sites')?Response.json(siteData):maps(url);
 };
 return {fetcher,calls};
}
const run=(m,extra={})=>googlePass({domains,clock,env,fetcher:m.fetcher,...extra});
test('discovers every property, protects private names, avoids held and unreadable requests',async()=>{
 const m=mock(),data=await run(m),json=JSON.stringify(data);
 assert.equal(data.status,'ok');
 assert.equal(m.calls.length,7);
 assert.equal(data.snapshot.counts.totalProperties,8);
 assert.equal(data.snapshot.counts.sitemapRead,5);
 assert.equal(data.snapshot.counts.readableProperties,7);
 assert.equal(data.snapshot.counts.heldProperties,1);
 assert.equal(data.snapshot.counts.platformProperties,1);
 assert.equal(data.snapshot.counts.aggregateOnly,4);
 assert.ok(m.calls.some(x=>x.includes(encodeURIComponent(primary))));
 assert.ok(m.calls.some(x=>x.includes('private-folder')));
 assert.ok(!m.calls.some(x=>/treatments|c\.example/.test(x)));
 assert.doesNotMatch(json,/treatments|private|demo-|off-list|secret|creator-profile/);
});
test('missing credentials, empty list, duplicates and OAuth errors preserve previous evidence',async()=>{
 const previous=await run(mock());
 const blocked=[await run(mock(),{env:{},previous}),await run(mock({siteEntry:[]}),{previous}),
   await run(mock({siteEntry:[rows[0],rows[0]]}),{previous}),
   await run(mock(),{previous,fetcher:async()=>new Response('secret',{status:400})})];
 for(const each of blocked){
   assert.equal(each.status,'blocked');assert.deepEqual(each.snapshot,previous.snapshot);
   assert.equal(googleStatus(each).fresh,false);
 }
 assert.equal(googleStatus(previous,now+86400001).status,'stale');
 assert.equal((await readGoogleMonitor(async()=>{throw Error()})).status,'unavailable');
});
test('quota pause rotates start and keeps dated maps, with mixed errors separate from success',async()=>{
 const previous=await run(mock()),m=mock(inventory,()=>new Response('',{status:429}));
 const data=await run(m,{parallel:1,previous});
 assert.equal(data.status,'partial');
 assert.equal(data.snapshot.counts.sitemapFailures,1);
 assert.equal(data.snapshot.counts.sitemapDeferred,4);
 assert.ok(data.snapshot.sites[0].properties[0].sitemap.processed);
 const next=mock(inventory,()=>Response.json({sitemap:[...success.sitemap,{path:'x',errors:'1'}]}));
 const b=await run(next,{previous:data,parallel:1});
 assert.notEqual(next.calls[2],m.calls[2]);
 assert.equal(b.snapshot.counts.withSitemapErrors,5);
 assert.equal(b.snapshot.sites[0].properties[0].sitemap.status,'errors');
});
test('domain and exact production HTTPS match separately from other URLs and indexing',async()=>{
 const monitor=await run(mock());
 const view={rows:domains.slice(0,4).map(domain=>({domain,gsc:{indexing:{indexedPages:12}},
   vercelProductionBinding:{productionHosts:[domain]}})),search:{bingVerified:4},productionScope:{}};
 const out=withGoogleMonitor(view,monitor);
 assert.deepEqual(out.rows.map(r=>r.gsc.status),['verified','hostname-mismatch','unverified','not-listed']);
 assert.equal(out.search.gscVerified,1);assert.equal(out.search.bingVerified,4);
 assert.equal(out.rows[0].gsc.indexing.indexedPages,12);
 assert.equal(out.rows[0].gsc.sitemapCurrent.status,'processed');
 assert.equal(out.search.actualAccount.counts.totalProperties,8);
 assert.equal(withGoogleMonitor(view,{...monitor,status:'blocked'}).rows,view.rows);
 const prefixOnly=await run(mock({siteEntry:[rows[1]]}));
 assert.equal(withGoogleMonitor(view,prefixOnly).search.gscVerified,0);
 view.rows[0].vercelProductionBinding.productionHosts=['www.a.example'];
 assert.equal(withGoogleMonitor(view,prefixOnly).search.gscVerified,1);
});
test('covers a large property set and does not treat absent status as success',async()=>{
 const many={siteEntry:Array.from({length:275},(_,i)=>({siteUrl:'sc-domain:test'+i+'.example',permissionLevel:'siteFullUser'}))};
 const full=await run(mock(many,()=>Response.json({sitemap:[{path:'x'}]})));
 assert.equal(full.snapshot.counts.sitemapRead,275);assert.equal(full.snapshot.counts.processed,0);
});

test('a missing property is detected on a new read without publishing removed or new private identifiers',async()=>{
 const previous=await run(mock());
 const next=await run(mock({siteEntry:[rows[0],rows[2],rows[3],rows[4],rows[5],rows[6],{...rows[7],permissionLevel:'siteOwner'}]}),{previous});
 assert.equal(next.snapshot.changes.propertyDelta,-1);
 assert.equal(next.snapshot.changes.gained,1);
 assert.equal(next.snapshot.changes.lost,1);
 assert.doesNotMatch(JSON.stringify(next),/off-list|private-folder/);
});
