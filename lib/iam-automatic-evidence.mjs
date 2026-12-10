import {createHash} from 'node:crypto';
import {readLatestCheckerNotice} from './iam-checker-notice.mjs';
export const IAM='industryarmymarketing.com';
const ORIGIN='https://www.'+IAM,URL_STATUS=ORIGIN+'/api/journal-runtime-status';
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):0;
const fresh=(v,now)=>stamp(v)>0&&stamp(v)<=now&&now-stamp(v)<=5400000;
const sha=b=>createHash('sha256').update(b).digest('hex');
const unknown=reason=>({status:'unknown',reason,scheduledVerified:false,browserVerified:false,completionAt:null});
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export const IAM_BINDING=Object.freeze({source:'https://github.com/SHTFTV/industryarmymarketing.com/blob/53db5a453444a1013ae791315c74ba11e745ac51/operations/iam/build-contract.json',blob:'695e4c4128347fbdf65a90e1bb98643e2437ff85',integration:'external-role-watchdog',owner:'Shared MarkEtt operations source owner'});
async function bytes(fetcher,url,limit){
 const r=await fetcher(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json,text/html,image/jpeg'}});
 if(r.status!==200)throw Error('http-'+r.status);
 if(Number(r.headers.get('content-length'))>limit)throw Error('response-too-large');
 const chunks=[];let size=0;
 if(r.body?.getReader){const reader=r.body.getReader();try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('response-too-large');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}}
 else {const b=Buffer.from(await r.arrayBuffer());if(b.length>limit)throw Error('response-too-large');chunks.push(b);}
 return {r,body:Buffer.concat(chunks)};
}
export async function readIamRuntime({fetcher=fetch,now=Date.now()}={}){
 const observedAt=new Date(now).toISOString();
 try{
  const {body}=await bytes(fetcher,URL_STATUS,131072),raw=JSON.parse(body.toString('utf8')),q=raw.queueStatus;
  if(raw.site!==IAM||raw.role!=='read-only-publication-consumer'||raw.producer!==false||raw.publisher!==false||!fresh(raw.observedAt,now)||q?.site!==IAM||q.scope!=='iam-hourly-v1')throw Error('runtime-contract-unavailable');
  const readiness={sourceUrl:URL_STATUS,checkedAt:observedAt,sourceObservedAt:raw.observedAt,stale:false,targetPlanned:150,contentReady:count(q.contentComplete),imagesReady:count(q.imageComplete),pairedReady:count(q.readyPairs),readyUnscheduled:count(q.readyUnscheduled),scheduledFuture:count(q.scheduledFuture),held:count(q.held),published:null,stockHours:count(q.readyPairs),stockDefinition:'Measured readyPairs includes scheduledFuture; one pair per hour, not a guarantee of release.'};
  const times={};for(const k of ['lastContentPreparedAt','lastImageCompletedAt','lastImageReviewAt','lastRefillAt','nextDueAt','lastPubliclyVerifiedAt'])times[k]=stamp(q[k])?q[k]:null;
  const roles={};for(const key of ['preparation','supervisor']){
   const r=q.roles?.[key],ok=r&&fresh(r.completionAt,now)&&stamp(r.attemptAt)>0&&stamp(r.attemptAt)<=stamp(r.completionAt)&&/^[a-zA-Z0-9:_-]{1,160}$/.test(r.receiptRef??'')&&['completed','passed','failed','held'].includes(r.result);
   roles[key]=!ok?unknown('Actual runtime completion missing or stale'):{status:['failed','held'].includes(r.result)?r.result:'observed',result:r.result,completionAt:r.completionAt,attemptAt:r.attemptAt,receiptRef:r.receiptRef,evidenceKind:key==='preparation'?'stage':'gate',scheduledVerified:false,browserVerified:false,reason:'Runtime-owned receipt; native dispatch provenance not independently verified'};
  }
  return {status:'available',url:URL_STATUS,readAt:observedAt,observedAt:raw.observedAt,bodySha256:sha(body),sourceCommit:/^[a-f0-9]{40}$/.test(raw.sourceCommit??'')?raw.sourceCommit:null,readiness,times,roles,lastPublicUrl:publicUrl(q.lastPubliclyVerifiedUrl),refill:{status:q.refillBatch?.status==='completed'?(q.refillBatch?.targetNewPairs===24&&count(q.refillBatch?.completedNewPairs)>=24&&stamp(q.refillBatch?.completedAt)&&stamp(q.refillBatch.completedAt)<=now?'completed':'unknown'):['active','budget-held'].includes(q.refillBatch?.status)?q.refillBatch.status:'unknown',targetNewPairs:q.refillBatch?.targetNewPairs===24?24:null,completedNewPairs:count(q.refillBatch?.completedNewPairs),completedAt:stamp(q.refillBatch?.completedAt)?q.refillBatch.completedAt:null},automaticPublicationVerified:false};
 }catch(e){return {status:'unknown',url:URL_STATUS,readAt:observedAt,reason:String(e.message).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,100)};}
}
function publicUrl(v){try{const u=new URL(v);return u.origin===ORIGIN&&/^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(u.pathname)&&!u.search&&!u.hash?u.href:null;}catch{return null;}}
const attr=(html,tag,key,value,out)=>{const tags=html.match(new RegExp('<'+tag+'\\b[^>]*>','gi'))??[];for(const t of tags){const a=Object.fromEntries([...t.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)].map(m=>[m[1].toLowerCase(),m[2]]));if(a[key]===value)return a[out]??null;}return null;};
const text=v=>String(v).replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&#x27;|&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
export async function observeIamPage(url,{fetcher=fetch,now=Date.now(),expected=null}={}){
 if(!publicUrl(url))return {status:'unknown',reason:'noncanonical-public-url'};
 try{
  const {body}=await bytes(fetcher,url,2000000),html=body.toString('utf8'),title=text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??''),canonical=attr(html,'link','rel','canonical','href'),imageUrl=attr(html,'meta','property','og:image','content');
  const article=html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1],bodyText=article?text(article.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')):null;
  let imageSha256=null,imageStatus='unknown';
  try{const u=new URL(imageUrl);if(u.protocol!=='https:'||u.hostname!=='ppdnkogmsfwhhknayolb.supabase.co'||!u.pathname.startsWith('/storage/v1/object/public/'))throw Error('image-origin-unapproved');const b=await bytes(fetcher,u.href,6000000);imageSha256=sha(b.body);imageStatus='observed';}catch{}
  return {status:'observed',url,observedAt:new Date(now).toISOString(),httpStatus:200,title,canonicalMatched:canonical===url,titleMatched:expected?title===expected.title:null,responseSha256:sha(body),fullArticleTextSha256:bodyText?sha(bodyText):null,articleTextWords:bodyText?bodyText.split(/\s+/).length:null,imageStatus,imageSha256,imageMatched:expected?imageSha256===expected.imageSha256:null,fullReviewedBodyMatched:false,bodyScope:'Full article text observation is separate from reviewed Markdown digest; exact normalization contract unavailable',automaticPublicationVerified:false};
 }catch(e){return {status:'unknown',url,observedAt:new Date(now).toISOString(),reason:String(e.message).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,100)};}
}
export async function collectIamFunctions({previous=null,fetcher=fetch,now=Date.now(),dispatch=null,runId=null,ownerDeliveryVerified=false}={}){
 const originalFetcher=fetcher,deadline=AbortSignal.timeout(20000);fetcher=(url,options={})=>originalFetcher(url,{...options,signal:options.signal?AbortSignal.any([options.signal,deadline]):deadline});
 const runtime=await readIamRuntime({fetcher,now}),checkerTransport=await readLatestCheckerNotice({fetcher,now,previous:previous?.checkerTransport});
 const due=checkerTransport.status==='observed-mechanical'?checkerTransport.proof?.due??[]:[];
 const targets=[...new Set([...due.map(d=>d.url),...(runtime.lastPublicUrl?[runtime.lastPublicUrl]:[])])].slice(0,4);
 const pages=[];for(const url of targets)pages.push(await observeIamPage(url,{fetcher,now,expected:due.find(d=>d.url===url)??null}));
 const roles={preparation:runtime.roles?.preparation??unknown('Active runtime unavailable'),publisher:unknown('Independent full live-body comparison and native publisher execution unverified'),visualChecker:unknown(checkerTransport.reason??'Checker notice unavailable'),supervisor:runtime.roles?.supervisor??unknown('Active runtime unavailable'),watchdog:unknown('No authenticated existing monitor dispatch')};
 if(checkerTransport.proof&&['observed-mechanical','failed'].includes(checkerTransport.status))roles.visualChecker={status:checkerTransport.status==='failed'?'failed':'observed',result:checkerTransport.proof.status,completionAt:checkerTransport.observedAt,scheduledVerified:checkerTransport.scheduledCheckerVerified===true,browserVerified:checkerTransport.browserMechanicalVerified===true,editorialApprovalVerified:false,reason:checkerTransport.reason,provenance:checkerTransport.provenance};
 if(dispatch?.authenticated===true&&['existing-cron-secret','existing-scoped-hmac','existing-inventory-cron-secret'].includes(dispatch.kind)&&runId)roles.watchdog={status:'observed',result:runtime.status==='available'&&checkerTransport.status==='observed-mechanical'?'assessed':'attention',completionAt:new Date(now).toISOString(),scheduledVerified:false,browserVerified:false,ownerDeliveryVerified,reason:'Existing authenticated monitor assessed IAM inputs; native trigger and delivered owner alert remain separate',binding:IAM_BINDING,provenance:{monitorRunId:runId,dispatchKind:dispatch.kind}};
 return {site:IAM,evaluatedAt:new Date(now).toISOString(),definedFunctions:5,roles,observedFunctions:Object.values(roles).filter(r=>r.status==='observed').length,runtime,checkerTransport,pages,automaticPublicationVerified:false,wholeChainVerified:false,missingInputs:[...(runtime.status!=='available'?['active-runtime-status']:[]),...(checkerTransport.status!=='observed-mechanical'?['current-provider-bound-checker-notice']:[]),'independent-reviewed-full-body-comparison','native-publisher-execution',...(roles.watchdog.status==='unknown'?['authenticated-monitor-assessment']:[])]};
}
export function iamFunctionAssessment(value,now=Date.now()){
 const issues=[],recoveries=[],at=new Date(now).toISOString();
 for(const [key,r] of Object.entries(value.roles)){
  const id='iam-function:'+key,good=r.status==='observed'&&key!=='publisher'&&fresh(r.completionAt,now);
  if(!good)issues.push({id,domain:IAM,worker:'iam-'+key,cause:'function-evidence',severity:'red',title:'IAM '+key+' evidence '+(r.status??'unknown')+'.',impact:r.reason,owner:'Existing IAM and shared monitor owners',nextAction:'Provide a fresh matching '+key+' outcome through the existing source; retain other failures and holds.',evidenceAt:r.completionAt??null,proofRef:r.provenance?.runUrl??URL_STATUS});
  else recoveries.push({id,verifiedAt:at,evidenceAt:r.completionAt,proofRef:r.provenance?.runUrl??(r.provenance?.monitorRunId?'monitor-run:'+r.provenance.monitorRunId:URL_STATUS+'#'+r.receiptRef),kind:'matching-iam-function-observation'});
 }
 return {issues,recoveries};
}
