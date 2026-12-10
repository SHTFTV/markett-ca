import {IAM_DOMAIN,canonicalSiteKey} from './lib/iam-operations.mjs';
export function renderIamOperations(parent,row){
 if(canonicalSiteKey(row?.domain)!==IAM_DOMAIN)return;
 const d=row.iamOperations,el=document.createElement('div');el.className='iam-operations-summary';parent.append(el);
 const line=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;el.append(e);};
 const when=v=>v?new Date(v).toLocaleString('en-US',{timeZone:'America/Los_Angeles'})+' Pacific':'unknown';
 line('strong','IAM publishing');
 if(!d){line('p','Current IAM operating evidence unavailable; no role or stock inferred.');return;}
 const campaign=d.campaign;
 if(campaign){
  const discovery=campaign.discovery;
  line('p',campaign.written+' campaign articles prepared · one every '+campaign.cadenceMinutes+' minutes · '+campaign.scheduledRemaining+' scheduled slots remaining.');
  line('small','Schedule verified '+when(campaign.scheduleCheckedAt)+' · next slot '+when(campaign.nextScheduledAt)+' · final slot '+when(campaign.lastScheduledAt)+'.');
  line('p',discovery.status==='available'?discovery.confirmed+' exact campaign articles appear in both RSS and sitemap.':'Campaign RSS or sitemap is currently unavailable.');
  if(discovery.delayedSlots?.length)line('small','Due slots missing from discovery after two minutes: '+discovery.delayedSlots.join(', ')+'.');
  if(discovery.latest){
   const link=document.createElement('a');
   link.href=discovery.latest.url;
   link.textContent='Latest campaign article in both feeds';
   el.append(link);
  }
  line('small','New images for this campaign '+campaign.newImages+' · no refill worker found at the '+when(campaign.replenisher.checkedAt)+' runtime inspection.');
  line('strong','Standing publisher evidence');
 }
 line('p','150 planned · content ready '+(d.readiness.contentReady??'unknown')+' · images ready '+(d.readiness.imagesReady??'unknown')+' · paired ready '+(d.readiness.pairedReady??'unknown')+' · published '+(d.readiness.published??'unknown')+' · held '+(d.readiness.held??'unknown'));
 line('small','Queue measured '+when(d.readiness.checkedAt)+(d.readiness.stale?' · stale / unverified':'')+'. Planned is not ready.');
 line('p',d.roles.defined+' site roles defined · '+d.roles.currentVerified+' currently observed function outcomes. This is not five running publishers.');
 for(const r of d.roles.siteRoles)line('small',r.name+': '+(r.status??'unknown')+(r.scheduledVerified?' · native scheduled checker verified':' · native scheduled execution unverified')+' · execution '+when(r.executionAt)+' · source checked '+when(r.checkedAt));
 line('p','Last execution receipt: '+when(d.lastExecution?.at)+' · '+(d.lastExecution?.result??'unknown')+(d.lastExecution?.stale?' · STALE':'')+' · verified posts '+(d.lastExecution?.verifiedPublicationCount??'unknown'));
 line('small','Legacy GitHub publisher paused; successful health wrappers and skipped jobs are not publications. Source observed '+when(d.legacyGithub.checkedAt)+'. Active publisher repair remains with the existing owner.');
 line('p','Hourly target: 60 minutes · warning after 60, stale after 90. Existing monitor reused; future actual publishing and owner alert delivery require receipts.');
 const a=d.automaticEvidence;
 line('small','Retained IAM assessment '+when(a?.evaluatedAt)+(a?.stale?' · STALE':'')+' · '+(a?.missingInputs?.join(', ')??'awaiting first actual monitor read'));
 if(a?.checkerTransport?.proof)line('small','Native checker '+a.checkerTransport.proof.checks.passed+'/'+a.checkerTransport.proof.checks.total+' mechanical checks · trigger '+a.checkerTransport.sourceEvent+' · due publications '+a.checkerTransport.proof.due.length+' · checked '+when(a.checkerTransport.observedAt)+'.');
 line('small','Checker scope: body header and rendered probes only. Independent full reviewed-body comparison and automatic publication remain unverified.');
 if(a?.runtime?.times)line('small','Content completed '+when(a.runtime.times.lastContentPreparedAt)+' · image completed '+when(a.runtime.times.lastImageCompletedAt)+' · refill '+when(a.runtime.times.lastRefillAt)+' · next due '+when(a.runtime.times.nextDueAt)+'.');
 if(a?.runtime?.refill)line('small','Refill batch '+a.runtime.refill.status+' · '+(a.runtime.refill.completedNewPairs??'unknown')+' / '+(a.runtime.refill.targetNewPairs??'unknown')+' NEW pairs. Total ready stock does not establish batch completion.');
 const p=d.lastPublicArticle;if(p)line('small','Latest live article checked '+when(p.verifiedAt)+' · feed-reported publication '+when(p.publishedAt)+' · execution trigger unknown.');
}
