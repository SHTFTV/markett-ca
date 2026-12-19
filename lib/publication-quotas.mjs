import {listingDay,listingProgress,listingSite,listingZone} from './listing-progress.mjs';
import policies from '../publication-plans.json' with {type:'json'};
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):0;
export const pacificDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(v??'')?v:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
export function publicationIdentity(e){return [e.site,e.url,e.publishedAt].join('|');}
export function slotFor(e,policy){
 if(policy?.site===listingSite && policy.perSection)return {key:listingDay(e.publishedAt),timezone:listingZone,basis:'Publication day in Dawson Creek'};
 return e.expectedScheduleSlot??{key:policy?.kind==='campaign'?'campaign:'+policy.campaignId:pacificDay(e.publishedAt),timezone:'America/Los_Angeles',basis:'reconciled from declared publication date and existing site plan'};}
function listingQuota(plan,proof,now) {
 const p=listingProgress(proof,now);
 const known=p.status!=='unknown';
 const receipts=known?proof.articles.map(a=>({
   id:publicationIdentity({...a,site:listingSite}),site:listingSite,url:a.url,title:a.title,
   publishedAt:a.publishedAt,verifiedAt:a.verifiedAt,publicationDatePrecision:'timestamp',
   expectedSlot:slotFor(a,plan)
 })):[];
 return {
   site:listingSite,date:p.date,timezone:p.timezone,status:p.status,verifiedToday:known?receipts.length:null,
   observedToday:known?receipts.length:null,matchedSlotVerified:p.filled??null,target:p.target,plan,
   expectedSlot:{key:p.date,dueAt:p.dueAt,timezone:p.timezone},bySection:p.bySection,previousDay:p.previous,
   reason:known?[p.summary,p.outstanding].filter(Boolean).join(' · '):'Current daily section counts are unverified.',
   blocker:known?null:'Daily publication proof is unavailable, stale or inconsistent.',
   nextAction:p.previous?.shortfall?'Review yesterday’s shortfall of '+p.previous.shortfall+' features separately.':null,
   credentialAction:null,completedAfterDeadline:null,scheduledExecutionVerified:false,receipts,campaignVerified:null
 };
}
export function quotaFor(site,events,{now=Date.now(),plans=policies.sites,listingProof}={}){
 if(site===listingSite){
  const policy=plans.find(p=>p.site===site);
  if(policy?.perSection)return listingQuota(policy,listingProof,now);
 }
 const today=pacificDay(new Date(now).toISOString()),plan=plans.find(p=>p.site===site),unique=new Map();
 for(const e of events)if(e.site===site&&e.status==='done'&&e.url&&stamp(e.verifiedAt)&&stamp(e.verifiedAt)<=now&&stamp(e.publishedAt)&&stamp(e.publishedAt)<=now&&e.withdrawn!==true&&!e.correction){const old=unique.get(e.url);if(!old||stamp(e.verifiedAt)>stamp(old.verifiedAt))unique.set(e.url,e);}
 const all=[...unique.values()],posts=all.filter(e=>pacificDay(e.publishedAt)===today),freshPosts=posts.filter(e=>now-stamp(e.verifiedAt)<=86400000),latest=all.sort((a,b)=>stamp(b.publishedAt)-stamp(a.publishedAt))[0];
 const matchedSlotPosts=freshPosts.filter(e=>!e.expectedScheduleSlot?.key||e.expectedScheduleSlot.key===today);let status='unknown',dueAt=null,target=null,reason='No current exact site publication plan/usable receipt coverage.',slotKey=today;
 if(plan){
  target=plan.minimum??null;reason=plan.label;
  if(plan.kind==='campaign'){const campaign=all.filter(e=>e.campaignId===plan.campaignId);slotKey='campaign:'+plan.campaignId;status=campaign.length>=plan.total?'published':'unknown';target=plan.total;reason=campaign.length+' verified campaign URLs against '+plan.total+'; calendar-day count remains separate.';}
  else if(plan.startDate&&today<plan.startDate){status='not-yet-due';dueAt=plan.firstDueAt;reason='This configured batch starts '+plan.startDate+'; earlier live posts are counted separately.';}
  else if(plan.kind==='interval'){target=null;dueAt=latest?new Date(stamp(latest.publishedAt)+plan.minutes*60000).toISOString():null;slotKey=dueAt??today;status=!latest?'unknown':now-stamp(latest.verifiedAt)>86400000?'unknown-stale':now>stamp(dueAt)?'missed':'not-yet-due';reason=dueAt?'Next '+plan.minutes+' minute cadence deadline after the latest verified article.':'No usable publication baseline for the cadence deadline.';}
  else {dueAt=plan.dueHour===undefined?today+'T23:59:59-08:00':today+'T'+String(plan.dueHour).padStart(2,'0')+':'+String(plan.dueMinute??0).padStart(2,'0')+':00-08:00';status=matchedSlotPosts.length>=plan.minimum?'published':now>stamp(dueAt)?'missed':'not-yet-due';reason=status==='missed'?'Configured deadline elapsed without enough matching verified receipts. This is a missed receipt/slot, not proof that zero articles exist.':status==='published'?'Verified distinct public article receipts meet this daily minimum.':'Waiting for the configured deadline; no completed quota inferred.';}
 }
 const credential=events.find(e=>e.site===site&&e.status==='failed'&&e.credentialNeededConfirmed===true&&e.credentialAction==='owner-sign-in'&&stamp(e.verifiedAt)<=now&&now-stamp(e.verifiedAt)<=86400000&&/^https:\/\/[^?#]+$/.test(e.evidenceUrl??''));if(credential&&!['published','not-yet-due'].includes(status))status='credential-needed';
 const blocker=status==='credential-needed'?'Current publisher evidence explicitly confirms owner sign-in is required.':status==='missed'?(plan?.blocker??'Existing owner must reconcile the expected slot with the actual live article and its publication receipt. No verified sign-in blocker is attached.'):status.startsWith('unknown')?'Target, current receipt source or fresh article verification is missing/stale.':null;
 return {site,date:today,timezone:'America/Los_Angeles',status,verifiedToday:freshPosts.length?freshPosts.length:null,observedToday:posts.length||null,matchedSlotVerified:matchedSlotPosts.length||null,target,plan:plan??null,expectedSlot:{key:slotKey,dueAt,timezone:'America/Los_Angeles'},reason,blocker,nextAction:status==='missed'?'Existing site owner: inspect the exact due slot, publish result and receipt ingestion; repair the actual recorded blocker.':status.startsWith('unknown')?'Connect the existing owner’s current schedule and public publication receipts; missing evidence is not zero.':null,credentialAction:status==='credential-needed'?'Colin needs to sign in to the existing site publishing account.':null,completedAfterDeadline:status==='published'&&dueAt&&freshPosts.some(e=>!/^\d{4}-\d{2}-\d{2}$/.test(e.publishedAt))?freshPosts.filter(e=>!/^\d{4}-\d{2}-\d{2}$/.test(e.publishedAt)).every(e=>stamp(e.publishedAt)>stamp(dueAt)):null,scheduledExecutionVerified:false,receipts:freshPosts.map(e=>({id:publicationIdentity(e),site,url:e.url,title:e.title,publishedAt:e.publishedAt,verifiedAt:e.verifiedAt,publicationDatePrecision:/^\d{4}-\d{2}-\d{2}$/.test(e.publishedAt)?'calendar-date-only':'timestamp',expectedSlot:slotFor(e,plan)})),campaignVerified:plan?.kind==='campaign'?all.filter(e=>e.campaignId===plan.campaignId).length:null};
}
export function withPublicationQuotas(view,events,{now=Date.now(),plans=policies.sites,listingProof}={}){
 const names=[...new Set([...view.rows.map(r=>r.domain),...(view.migrationBacklog??[]).map(r=>r.domain),...plans.map(p=>p.site)])],sites=names.map(s=>quotaFor(s,events,{now,plans,listingProof})),by=new Map(sites.map(s=>[s.site,s]));
 const attach=r=>{
   const q=by.get(r.domain);
   if(r.domain!==listingSite||!q?.plan?.perSection)return {...r,publicationQuota:q};
   // Keep observed article ages and operational issues. A two-hour alert
   // would imply a per-article deadline the listing desk does not have.
   const known=q.status!=='unknown';
   const reason=[q.reason,q.nextAction].filter(Boolean).join(' ');
   const checkedAt=new Date(now).toISOString();
   const contentFreshness={...r.contentFreshness,checkedAt,thresholdMinutes:null,
     attention:!known||!!q.previousDay?.shortfall,reason,reasonEvidenceAt:checkedAt};
   const publicationFreshness={...r.publicationFreshness,targetSeconds:null,targetLabel:q.plan.label,
     status:q.status,targetMetAtObservation:known?q.status==='published':null,
     overdueSeconds:known?0:null,reason,quotaCheckedAt:checkedAt};
   return {...r,publicationQuota:q,contentFreshness,publicationFreshness};
 };
 return {...view,rows:view.rows.map(attach),migrationBacklog:(view.migrationBacklog??[]).map(attach),publicationQuotas:{checkedAt:new Date(now).toISOString(),date:pacificDay(new Date(now).toISOString()),timezone:'America/Los_Angeles',sites,verifiedTodayKnownTotal:sites.reduce((n,q)=>n+(q.verifiedToday??0),0),sitesWithUnknownCount:sites.filter(q=>q.verifiedToday===null).length,definition:'Distinct actual public publication receipts compared with each sourced site plan. Unknown counts are null, not zero; builds/drafts/failures do not count.'}};
}
export function quotaIncidents(quotas,now=Date.now(),previous=[]){
 const exactRecoveries=[];for(const old of previous.filter(i=>i.status==='open'&&i.cause==='missed-publication-slot')){const q=quotas.find(q=>q.site===old.domain),receipt=q?.receipts.find(r=>'publication-slot:'+q.site+':'+r.expectedSlot.key===old.id&&stamp(r.verifiedAt)>=stamp(old.evidenceAt));if(receipt)exactRecoveries.push({id:old.id,verifiedAt:new Date(now).toISOString(),evidenceAt:receipt.verifiedAt,proofRef:receipt.url,kind:'matching-exact-publisher-slot'});}
 return {issues:quotas.filter(q=>['missed','credential-needed'].includes(q.status)).map(q=>({id:'publication-slot:'+q.site+':'+q.expectedSlot.key,domain:q.site,worker:'existing-site-publisher',cause:'missed-publication-slot',severity:'red',title:'Missed publication receipt: '+q.site+' · '+q.expectedSlot.key,reason:q.reason,impact:q.blocker,owner:'Existing site publisher owner',nextAction:q.nextAction,evidenceAt:q.expectedSlot.dueAt,proofRef:q.plan?.source??null})),recoveries:[...exactRecoveries,...quotas.filter(q=>q.status==='published').map(q=>({id:'publication-slot:'+q.site+':'+q.expectedSlot.key,verifiedAt:new Date(now).toISOString(),evidenceAt:q.receipts.at(-1)?.verifiedAt,proofRef:q.receipts.at(-1)?.url,kind:'matching-site-schedule-slot'}))]};
}
