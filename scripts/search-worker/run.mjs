import {registry} from '../../api/registry-data.js';
import {googlePass,jobObservation} from './google-monitor.mjs';
import {operatingSites} from './operating-sites.mjs';
import {advance} from './onboard.mjs';
import {writeFile} from 'node:fs/promises';
import {initial,tick,monitor,iso,transition} from './core.mjs';
import {searchEvidence} from '../../api/search-evidence.js';
const scope=[...new Set([...searchEvidence.scope109,...operatingSites])];
const repo=process.env.GITHUB_REPOSITORY,token=process.env.GITHUB_TOKEN,branch='search-worker-state';
if(!repo||!token)throw Error('GitHub runtime authentication missing');
async function gh(path,method='GET',data){const r=await fetch('https://api.github.com/repos/'+repo+'/'+path,{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},...(data?{body:JSON.stringify(data)}:{})});if(!r.ok){const e=Error('GitHub '+r.status+' '+path);e.status=r.status;throw e;}return r.status===204?null:r.json();}
try{await gh('git/ref/heads/'+branch);}catch(e){if(e.status!==404)throw e;const base=await gh('git/ref/heads/main');await gh('git/refs','POST',{ref:'refs/heads/'+branch,sha:base.object.sha});}
let sha,state;try{const f=await gh('contents/search-worker-state.json?ref='+branch);sha=f.sha;state=JSON.parse(Buffer.from(f.content,'base64').toString());}catch(e){if(e.status!==404)throw e;state=initial(scope);}
for(const domain of scope)if(domain!=='treatments.tv'&&!state.jobs.some(j=>j.domain===domain))state.jobs.push({id:domain,domain,status:'queued',attempts:0,gsc:null,bing:null,inventorySource:operatingSites.includes(domain)?'recorded-operating-site':'historical-109'});
state.runUrl=process.env.RUN_URL??null;state.scheduleEvidence??={worker:null,watchdog:null};if(process.env.RUN_EVENT==='schedule')state.scheduleEvidence[process.env.WORKER_MODE??'worker']={observedAt:iso(Date.now()),runUrl:state.runUrl,event:'schedule'};
async function save(s){const r=await gh('contents/search-worker-state.json','PUT',{branch,message:'Checkpoint search verification '+(process.env.WORKER_MODE??'worker')+' [skip ci]',content:Buffer.from(JSON.stringify(s,null,2)+'\n').toString('base64'),...(sha?{sha}:{})});sha=r.content.sha;}
const unavailable=reason=>({status:'blocked',propertyVerified:null,checkedAt:iso(Date.now()),reason});
async function verify(domain){const result={};const blockers=[];
let googleToken;
if (process.env.ONBOARDING_ENABLED !== 'true') {
  result.gsc = jobObservation(state.googleMonitor,domain,unavailable);
  if (result.gsc.status === 'blocked') blockers.push(result.gsc.reason);
  else if (result.gsc.sitemapError) blockers.push('Google sitemap check incomplete.');
} else {
googleToken=process.env.GOOGLE_ACCESS_TOKEN;
if(process.env.GOOGLE_REFRESH_TOKEN&&process.env.GOOGLE_CLIENT_ID&&process.env.GOOGLE_CLIENT_SECRET){try{const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',refresh_token:process.env.GOOGLE_REFRESH_TOKEN,client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET}),signal:AbortSignal.timeout(15000)});const body=await r.json();googleToken=r.ok?body.access_token:null;}catch{googleToken=null;}}

if(!googleToken){result.gsc=unavailable('Google API credential not configured');blockers.push('Google: configure existing authorized Search Console and Site Verification runtime access.');}else{const property=searchEvidence.records[domain]?.gsc?.property??'sc-domain:'+domain;const headers={Authorization:'Bearer '+googleToken};const r=await fetch('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property),{headers,signal:AbortSignal.timeout(15000)});if(!r.ok){result.gsc={...unavailable('Google API HTTP '+r.status),httpStatus:r.status,property};if([403,404].includes(r.status)){const inventory=await fetch('https://www.googleapis.com/webmasters/v3/sites',{headers,signal:AbortSignal.timeout(15000)});if(inventory.ok){const list=await inventory.json();result.gsc.listed=(list.siteEntry??[]).some(x=>x.siteUrl===property);}}blockers.push('Google API HTTP '+r.status+'; owner must restore runtime authorization.');}else{const data=await r.json();const maps=await fetch('https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)+'/sitemaps',{headers,signal:AbortSignal.timeout(15000)});const body=maps.ok?await maps.json():{};result.gsc={status:'checked',property,propertyVerified:['siteOwner','siteFullUser','siteRestrictedUser'].includes(data.permissionLevel),checkedAt:iso(Date.now()),sitemaps:(body.sitemap??[]).map(x=>({url:x.path,errors:x.errors,isPending:x.isPending,lastDownloaded:x.lastDownloaded})),sitemapHttp:maps.status};if(!maps.ok)blockers.push('Google sitemap API HTTP '+maps.status);}}
}
if(!process.env.BING_API_KEY){result.bing=unavailable('Bing API credential not configured');blockers.push('Bing: configure existing authorized Webmaster API runtime access.');}else{const site=searchEvidence.records[domain]?.bing?.property??'https://'+domain+'/';const root='https://ssl.bing.com/webmaster/api.svc/json/';const u=new URL(root+'GetUserSites');u.searchParams.set('apikey',process.env.BING_API_KEY);const r=await fetch(u,{signal:AbortSignal.timeout(15000)});if(!r.ok){result.bing=unavailable('Bing API HTTP '+r.status);blockers.push('Bing API HTTP '+r.status+'; owner must restore runtime authorization.');}else{const data=await r.json();const match=(data.d??[]).find(x=>x.Url?.replace(/^https?:\/\/(www\.)?/,'').replace(/\/$/,'')===domain);result.bing={status:'checked',property:match?.Url??site,exists:!!match,...(match?.AuthenticationCode&&/^[a-f0-9]{20,64}$/i.test(match.AuthenticationCode)?{dnsChallenge:{name:match.AuthenticationCode,value:'verify.bing.com'}}:{}),propertyVerified:match?match.IsVerified===true:null,checkedAt:iso(Date.now())};if(match){const m=new URL(root+'GetFeeds');m.searchParams.set('apikey',process.env.BING_API_KEY);m.searchParams.set('siteUrl',match.Url);const mr=await fetch(m,{signal:AbortSignal.timeout(15000)});result.bing.sitemapHttp=mr.status;if(mr.ok){const body=await mr.json();result.bing.sitemaps=(body.d??[]).map(x=>({url:x.Url,status:x.Status,lastCrawled:x.LastCrawled}));}else blockers.push('Bing sitemap API HTTP '+mr.status);}}}
if(result.gsc?.status==='checked'&&result.gsc.propertyVerified!==true)blockers.push('Google property ownership not verified; exact site setup required.');if(result.bing?.status==='checked'&&result.bing.propertyVerified!==true)blockers.push('Bing property not verified or not listed; exact site setup required.');
const job=state.jobs.find(j=>j.domain===domain);
if(process.env.ONBOARDING_ENABLED==='true'){
 try{result.onboarding=await advance(domain,result,{allowedDomains:scope,progress:job?.onboardingProgress??{},googleToken,bingKey:process.env.BING_API_KEY,godaddyAuthorization:process.env.GODADDY_AUTHORIZATION,
 privateChallenge:async challenge=>{if(process.env.RUNNER_TEMP)await writeFile(process.env.RUNNER_TEMP+'/search-challenge-'+domain+'.json',JSON.stringify(challenge),{mode:0o600});},
 beforeMutation:async details=>{job.onboardingIntent={domain,engine:details.engine,type:details.type,at:iso(Date.now()),...(details.property?{property:details.property}:{}),...(details.sitemapUrl?{sitemapUrl:details.sitemapUrl}:{}),...(details.record?{verificationRecordType:details.record.type}:{} )};await save(state);}});
 if(result.onboarding?.blocker)blockers.push(result.onboarding.blocker);
 }catch(e){result.onboarding={status:'blocked',blocker:e.code??'Bounded onboarding action failed; inspect authenticated provider response.'};blockers.push(result.onboarding.blocker);}
}
// Public state never contains provider verification tokens or registrar authorization.
if(result.bing)delete result.bing.dnsChallenge;
result.blocker=blockers.length?blockers.join(' '):null;return result;}
if(process.env.WORKER_MODE==='watchdog'){let publication=[];try{const r=await fetch('https://markett-ca.vercel.app/api/portfolio-status',{signal:AbortSignal.timeout(30000)});if(r.ok){const p=await r.json();publication=(p.rows??[]).map(x=>({domain:x.domain,overdue:x.overdue,reason:x.schedule?.lastRunOutcome?.status??'No successful publication in recorded cadence; inspect publisher.'}));state.publicationMonitor={checkedAt:iso(Date.now()),status:'connected'};}else state.publicationMonitor={checkedAt:iso(Date.now()),status:'unknown',reason:'Publication endpoint HTTP '+r.status};}catch{state.publicationMonitor={checkedAt:iso(Date.now()),status:'unknown',reason:'Publication endpoint unavailable'};}if(!state.watchdogProbe){state.watchdogProbe={status:'stopped',heartbeatAt:iso(Date.now()-3600000),injectedAt:iso(Date.now())};}
const probeStale=Date.now()-Date.parse(state.watchdogProbe.heartbeatAt)>2700000;
transition(state,'watchdog-self-test',probeStale,'TEST: deliberately stopped probe detected by independent watchdog; no production job was stopped.',Date.now());
state.watchdogProbe.detectedAt??=iso(Date.now());if(!probeStale)state.watchdogProbe.recoveryVerifiedAt=iso(Date.now());
monitor(state,Date.now(),publication);await save(state);}else {
  // Run even if the legacy queue is idle. The original job leases, history
  // and cursor remain independent of the read-only account inventory.
  const now = Date.now();
  if ([state.runtime?.lease, state.googleLease].some(l=>Date.parse(l?.expiresAt)>now))
    throw Error('Active lease; refusing duplicate execution');
  state.googleLease = {expiresAt:iso(now+180000)};
  await save(state);
  const previous = state.googleMonitor;
  try {
    state.googleMonitor = await googlePass({previous,
      domains:[...scope,...registry.filter(r=>!r.excluded).map(r=>r.domain)]});
  } catch {
    state.googleMonitor = {status:'blocked', reason:'monitor-failed',
      attemptedAt:iso(now), snapshot:previous?.snapshot ?? null};
  }
  state.googleMonitor.runUrl = state.runUrl;
  state.googleLease = null;
  const m = state.googleMonitor;
  transition(state,'google-inventory',m.status==='blocked',
    'Google account read failed. Check the read-only Search Console connection.',now);
  if (m.status!=='blocked') {
    transition(state,'google-incomplete',m.status==='partial',
      'Some Google sitemap reports could not be read. Check the direct account monitor.',now);
    const c = m.snapshot.counts;
    transition(state,'google-map-errors',c.withSitemapErrors>0 || (m.status==='partial' &&
      state.alerts.some(a=>a.key==='google-map-errors' && !a.resolvedAt)),
      'Google reports sitemap processing errors. Review the affected properties.',now);
  }
  await save(state);
  await tick(state,verify,Date.now(),save);if(state.watchdogProbe){state.watchdogProbe.status='running';state.watchdogProbe.heartbeatAt=iso(Date.now());state.watchdogProbe.recoveredByRun=process.env.RUN_URL;await save(state);}}
console.log(JSON.stringify({status:state.runtime?.status,currentSite:state.runtime?.currentSite,monitor:state.monitor,runUrl:process.env.RUN_URL}));
