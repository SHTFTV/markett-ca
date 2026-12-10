export const IAM_DOMAIN='industryarmymarketing.com';
const ts=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):0;
const date=v=>ts(v)?new Date(v).toISOString():null;
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function canonicalSiteKey(v){return String(v??'').trim().toLowerCase().replace(/^https?:\/\//,'').replace(/^www\./,'').split(/[/?#]/)[0];}
export function matchesSiteQuery(domain,query){const key=canonicalSiteKey(domain),q=String(query??'').trim().toLowerCase(),normal=canonicalSiteKey(q);return key.includes(normal)||(key===IAM_DOMAIN&&['iam','industry army marketing'].some(a=>a.includes(q)));}
export function projectIamReadiness(data,now=Date.now()){
 const raw=data.readiness??data.queueReadiness??{},at=date(raw.checkedAt);
 return {checkedAt:at,stale:!at||ts(at)>now||now-ts(at)>7200000,targetPlanned:150,contentReady:count(raw.contentReady),imagesReady:count(raw.imagesReady),pairedReady:count(raw.pairedReady),published:count(raw.published),held:count(raw.held),scope:'Existing IAM publisher measured queue only; target is not prepared stock.'};
}
export function withIamOperations(view,receipts,snapshot,now=Date.now(),automatic=null,campaign=null){
 const current=automatic?.site===IAM_DOMAIN?automatic:null,currentFresh=current&&ts(current.evaluatedAt)<=now&&now-ts(current.evaluatedAt)<=900000;
 const receipt=receipts.find(r=>canonicalSiteKey(r.domain)===IAM_DOMAIN),readiness=currentFresh&&current.runtime?.status==='available'?current.runtime.readiness:projectIamReadiness({},now);
 const project=row=>{
  if(canonicalSiteKey(row.domain)!==IAM_DOMAIN)return row;
  const next={...row};const p=snapshot.latestPublicArticle;
  if(p&&ts(p.verifiedAt)<=now&&ts(p.publishedAt)<=now&&ts(p.publishedAt)>Math.max(ts(row.lastPublication?.publishedAt),ts(row.latestObservedPublication?.publishedAt))){next.retainedLatestObservedPublication=row.latestObservedPublication??row.lastPublication??null;next.latestObservedPublication=p;}
  const currentRoles=(row.fourRoles?.roles??[]).map(r=>({role:r.role,name:r.name,verified:r.ok===true&&ts(r.at)>now-7200000&&ts(r.at)<=now,checkedAt:r.sourceCheckAt??null,executionAt:r.at??null}));
  next.iamOperations={canonicalDomain:IAM_DOMAIN,displayName:'Industry Army Marketing (IAM)',aliases:['IAM','Industry Army Marketing','www.industryarmymarketing.com'],observedAt:new Date(now).toISOString(),monitoring:{expectedPublicationMinutes:60,warningMinutes:60,staleMinutes:90,source:'Existing central monitor; no new timer or publisher',successfulWrapperIsPublication:false},
   readiness,campaign,automaticEvidence:current?{...current,stale:!currentFresh}:null,roles:{defined:5,currentVerified:currentFresh?Object.values(current.roles).filter(r=>r.status==='observed').length:0,siteRoles:['preparation','publisher','visualChecker','supervisor','watchdog'].map(role=>{const r=current?.roles?.[role];return {role,name:role,status:currentFresh?r?.status??'unknown':'unknown',verified:currentFresh&&r?.status==='observed',executionAt:r?.completionAt??null,checkedAt:current?.evaluatedAt??null,reason:currentFresh?r?.reason:'Awaiting a current retained IAM monitor assessment',scheduledVerified:currentFresh&&r?.scheduledVerified===true};}),legacyFourRoles:currentRoles,coordinatorIsSeparate:true,meaning:'Five functional outcomes; observed monitor/checker work does not prove publishing or unattended execution.'},
   legacyLastExecution:receipt?{at:receipt.lastRunAt,result:receipt.status,event:receipt.event,evidenceAt:receipt.sourceTimestamp,writerExecuted:receipt.writerExecuted,verifiedPublicationCount:receipt.verifiedPublicationCount,runUrl:receipt.runUrl,stale:!ts(receipt.sourceTimestamp)||now-ts(receipt.sourceTimestamp)>5400000}:null,
   lastExecution:currentFresh?{at:current.evaluatedAt,result:'IAM monitoring assessment; publisher execution unverified',verifiedPublicationCount:null,stale:false}:null,legacyGithub:snapshot.legacyGithub,lastPublicArticle:next.latestObservedPublication??next.lastPublication??null,publicationTrigger:'unknown until matched active publisher receipt',faultsRetained:(row.activeIncidents??[]).length};
  return next;
 };
 return {...view,rows:view.rows.map(project),migrationBacklog:(view.migrationBacklog??[]).map(project)};
}
