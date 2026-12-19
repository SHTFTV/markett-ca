import test from 'node:test';
import assert from 'node:assert/strict';
import {listingSite,listingZone,listingDay,listingProgress,listingSections,applyListingProgress} from './lib/listing-progress.mjs';
import {quotaFor,withPublicationQuotas} from './lib/publication-quotas.mjs';
import {checkAll} from './lib/pulse-check.mjs';
import config from './lib/pulse-sites.json' with {type:'json'};

const now=Date.parse('2026-12-19T19:00:00Z');
const stamp='2026-12-19T07:01:00Z';
const site=config.sites.find(s=>s.domain===listingSite);
function proof(numbers=[0,2,1,1,3,3]) {
  const bySection=Object.fromEntries(listingSections.map((s,i)=>[s,numbers[i]]));
  const articles=listingSections.flatMap(s=>Array.from({length:bySection[s]},(_,i)=>({
    collection:s,url:'https://www.loveourlistings.com/journal/we-love-'+s+'-'+i+'/',
    propertyId:s+'-'+i,publishedAt:stamp,verifiedAt:stamp,title:'A listing'
  })));
  const shortfall=numbers.reduce((n,v)=>n+Math.max(0,3-v),0);
  return {site:listingSite,timezone:listingZone,date:listingDay(now),bySection,articles,
    distinctNewLiveVerifiedPosts:articles.length,shortfall,targetMet:shortfall===0,targetPerSection:3,dailyTargetMinimum:18};
}
function row(p) {
  const r={up:true,light:'green',problems:[]};
  applyListingProgress(r,p,now);
  return r;
}

test('same daily section totals on both boards, independent of rolling 24h or Pacific midnight',async t=>{
  const p=proof();
  const events=p.articles.map(a=>({...a,status:'done'}));
  events.push({...events[0],url:events[0].url+'older/',publishedAt:'2026-12-19T06:45:00Z'});
  const failed={status:'failed',checkedAt:stamp,title:'Monitor'};
  events.push(...['publisher','visual','supervisor'].map(role=>({...failed,id:'role-alert:'+role})));
  events.push({...failed,id:listingSite+':hold:one',sourceUrl:'https://example.org/listing'});
  let status=200;
  t.mock.method(global,'fetch',async href=>{
    const u=new URL(href);
    if(u.hostname.endsWith('.supabase.co'))return Response.json([]);
    if(u.pathname==='/')return new Response('',{status});
    if(u.pathname==='/daily-publication-proof.json')return Response.json(p);
    if(u.pathname==='/publication-results.json')return Response.json({events});
    return new Response('',{status:404});
  });
  const check=()=>checkAll({sites:[site]},{now});
  const {sites:[r],totals}=await check();
  assert.equal(r.light,'progress');
  assert.equal(totals.progress,1);
  assert.equal(r.overdueMinutes,0);
  assert.equal(r.postsLast24h,11);
  assert.equal(r.monitorAlerts.length,3);
  assert.equal(r.candidateHoldsLast24h,1);
  assert.equal(r.failuresLast24h,0);
  assert.equal(r.listingProgress.shortfall,8);
  assert.match(r.nextTarget,/10 \/ 18/);
  assert.match(r.listingProgress.outstanding,/waterfront 3/);
  const quota=quotaFor(listingSite,events,{now,listingProof:p});
  assert.equal(quota.target,18);
  assert.equal(quota.verifiedToday,10);
  assert.equal(quota.status,'in-progress');
  assert.equal(quota.expectedSlot.dueAt,'2026-12-20T07:00:00.000Z');
  assert.equal(quota.receipts[0].expectedSlot.key,p.date);
  events.push({...failed,id:'publisher:failed'});
  assert.equal((await check()).sites[0].failuresLast24h,1);
  status=503;
  assert.equal((await check()).sites[0].light,'red');
});

test('excess in one section cannot stand in for another',()=>{
  const p=proof([4,3,3,3,3,2]);
  assert.equal(row(p).light,'progress');
  assert.equal(listingProgress(p,now).filled,17);
  const complete=proof([3,3,3,3,3,3]);
  assert.equal(row(complete).light,'green');
  assert.equal(quotaFor(listingSite,[],{now,listingProof:complete}).status,'published');
});

test('stale, duplicate, wrong-site, inconsistent or future proofs never turn green or create a missed day',()=>{
  for(const edit of [
    p=>p.date='2026-12-18',p=>p.site='example.com',p=>p.bySection.ranches++,
    p=>p.articles[0].url=p.articles[1].url,p=>p.articles[0].propertyId=p.articles[1].propertyId,
    p=>p.articles[0].publishedAt='2026-12-19T06:59:59Z',p=>p.articles[0].verifiedAt='2026-12-20T10:00:00Z'
  ]){
    const p=proof();edit(p);
    assert.equal(row(p).light,'grey');
    assert.equal(row(p).listingProgress.previous,null);
  }
  assert.equal(row(null).light,'grey');
  assert.equal(quotaFor(listingSite,[],{now}).verifiedToday,null);
});

test('Dawson Creek day boundary, missed prior day reported separately without rolling the deficit forward',()=>{
  const p=proof();
  assert.equal(listingProgress(p,Date.parse('2026-12-20T06:59:59Z')).status,'in-progress');
  assert.equal(listingProgress(p,Date.parse('2026-12-20T07:00:00Z')).status,'unknown');
  p.previousDay={date:'2026-12-18',bySection:proof([2,3,3,3,3,3]).bySection,shortfall:1,targetMet:false};
  const r=row(p);
  assert.equal(r.light,'yellow');
  assert.equal(r.listingProgress.shortfall,8);
  assert.match(r.problems[0],/Yesterday closed 1 short/);
});

test('priority cards use the daily plan while retaining operational issues and observed ages',()=>{
  const issue={cause:'image-qa',title:'Archive photo needs review'};
  const base={domain:listingSite,status:'red',issues:[issue],
    publicationFreshness:{targetSeconds:7200,publicationAgeSeconds:12000},
    contentFreshness:{thresholdMinutes:120,attention:true,ageMinutes:200}};
  const other={...base,domain:'other.com'};
  const view={rows:[base,other],migrationBacklog:[base]};
  const report=withPublicationQuotas(view,[],{now,listingProof:proof()});
  for(const r of [report.rows[0],report.migrationBacklog[0]]){
    assert.equal(r.publicationFreshness.status,'in-progress');
    assert.equal(r.publicationFreshness.targetSeconds,null);
    assert.equal(r.contentFreshness.attention,false);
    assert.equal(r.contentFreshness.ageMinutes,200);
    assert.equal(r.status,'red');
    assert.deepEqual(r.issues,[issue]);
  }
  assert.equal(report.rows[1].contentFreshness.thresholdMinutes,120);
  assert.equal(withPublicationQuotas(view,[],{now}).rows[0].contentFreshness.attention,true);
});
