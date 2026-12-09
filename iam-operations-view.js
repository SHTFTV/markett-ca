import {IAM_DOMAIN,canonicalSiteKey} from './lib/iam-operations.mjs';
export function renderIamOperations(parent,row){
 if(canonicalSiteKey(row?.domain)!==IAM_DOMAIN)return;
 const d=row.iamOperations,el=document.createElement('div');el.className='iam-operations-summary';parent.append(el);
 const line=(tag,value)=>{const e=document.createElement(tag);e.textContent=value;el.append(e);};
 const when=v=>v?new Date(v).toLocaleString('en-US',{timeZone:'America/Los_Angeles'})+' Pacific':'unknown';
 line('strong','IAM · hourly publishing readiness');
 if(!d){line('p','Current IAM operating evidence unavailable; no role or stock inferred.');return;}
 line('p','150 planned · content ready '+(d.readiness.contentReady??'unknown')+' · images ready '+(d.readiness.imagesReady??'unknown')+' · paired ready '+(d.readiness.pairedReady??'unknown')+' · published '+(d.readiness.published??'unknown')+' · held '+(d.readiness.held??'unknown'));
 line('small','Queue measured '+when(d.readiness.checkedAt)+(d.readiness.stale?' · stale / unverified':'')+'. Planned is not ready.');
 line('p',d.roles.defined+' site roles defined · '+d.roles.currentVerified+' current verified running receipts. Central coordinator is separate.');
 for(const r of d.roles.siteRoles)line('small',r.name+': '+(r.verified?'current execution verified':'execution unverified')+' · execution '+when(r.executionAt)+' · source checked '+when(r.checkedAt));
 line('p','Last execution receipt: '+when(d.lastExecution?.at)+' · '+(d.lastExecution?.result??'unknown')+(d.lastExecution?.stale?' · STALE':'')+' · verified posts '+(d.lastExecution?.verifiedPublicationCount??'unknown'));
 line('small','Legacy GitHub publisher paused; successful health wrappers and skipped jobs are not publications. Source observed '+when(d.legacyGithub.checkedAt)+'. Active publisher repair remains with the existing owner.');
 line('p','Hourly target: 60 minutes · warning after 60, stale after 90. Existing monitor reused; future actual publishing and owner alert delivery require receipts.');
 const p=d.lastPublicArticle;if(p)line('small','Latest live article checked '+when(p.verifiedAt)+' · feed-reported publication '+when(p.publishedAt)+' · execution trigger unknown.');
}
