import {createHash} from 'node:crypto';
const REPO='SHTFTV/industryarmymarketing.com',RID=1309218236,WID=415391727,PATH='.github/workflows/iam-runtime-smoke.yml';
const API='https://api.github.com/repos/'+REPO,TITLE='IAM_READONLY_PROOF_V1',SITE='industryarmymarketing.com',ORIGIN='https://www.'+SITE;
const time=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):0;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=10000;
const keys=(v,a)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>a.includes(k));
const unknown=reason=>({status:'unknown',reason,scheduledCheckerVerified:false,automaticPublicationVerified:false,proof:null});
function publicUrl(v){try{const u=new URL(v);return u.origin===ORIGIN&&/^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(u.pathname)&&!u.search&&!u.hash;}catch{return false;}}
export function consumeCheckerNotice({repository:r,workflow:w,run,job,checkRun:c,annotations:a}={}, {now=Date.now(),maxAgeMs=5400000}={}){
 if(r?.id!==RID||r.full_name!==REPO||r.private!==false||r.visibility!=='public'||w?.id!==WID||w.path!==PATH||w.state!=='active')return unknown('provider-repository-workflow-mismatch');
 if(run?.repository?.id!==RID||run.repository.full_name!==REPO||run.head_repository?.id!==RID||run.workflow_id!==WID||run.path!==PATH||run.head_branch!=='main'||!/^[a-f0-9]{40}$/.test(run.head_sha??'')||!['push','schedule','workflow_dispatch'].includes(run.event)||run.status!=='completed')return unknown('provider-run-mismatch-or-incomplete');
 if(job?.run_id!==run.id||job.name!=='browser'||job.head_sha!==run.head_sha||job.status!=='completed'||job.conclusion!==run.conclusion||job.check_run_url!==API+'/check-runs/'+c?.id||c?.app?.slug!=='github-actions'||c.head_sha!==run.head_sha||c.status!=='completed'||c.conclusion!==job.conclusion||c.details_url!==job.html_url)return unknown('provider-job-check-mismatch');
 if(!Array.isArray(a)||a.length>30||!Number.isSafeInteger(c.output?.annotations_count)||c.output.annotations_count>30||c.output.annotations_count!==a.length||Buffer.byteLength(JSON.stringify(a))>65536)return unknown('annotations-missing-truncated-or-too-large');
 const matches=a.filter(x=>x.title===TITLE&&x.annotation_level==='notice');if(matches.length!==1)return unknown(matches.length?'duplicate-proof-notices':'proof-notice-missing');
 const message=matches[0].message;if(typeof message!=='string'||Buffer.byteLength(message)>6000)return unknown('proof-message-too-large');
 let p;try{p=JSON.parse(message);}catch{return unknown('proof-json-malformed');}
 if(!keys(p,['version','site','runId','observerHeadSha','checkedAt','observedAt','status','scope','publicationMutation','checks','viewports','due'])||p.version!==1||p.site!==SITE||p.runId!==run.id||p.observerHeadSha!==run.head_sha||p.scope!=='mechanical-only-no-editorial-or-whole-site-approval'||p.publicationMutation!==false)return unknown('proof-schema-or-source-mismatch');
 const started=time(job.started_at),finished=time(job.completed_at),checked=time(p.checkedAt),observed=time(p.observedAt);
 if(!started||!finished||!checked||!observed||checked<started-60000||checked>observed||observed>finished+60000||observed>now||now-observed>maxAgeMs)return unknown('proof-time-invalid-or-stale');
 if(!keys(p.checks,['total','passed','failed'])||!Object.values(p.checks).every(count)||p.checks.total<1||p.checks.passed+p.checks.failed!==p.checks.total||!Array.isArray(p.viewports)||p.viewports.length!==2)return unknown('proof-check-counts-invalid');
 const expected=new Map([[1440,1000],[390,844]]);let total=0,passed=0,failed=0;
 for(const v of p.viewports){if(!keys(v,['width','height','total','passed','failed'])||expected.get(v.width)!==v.height||![v.total,v.passed,v.failed].every(count)||v.total<1||v.passed+v.failed!==v.total)return unknown('proof-viewports-invalid');expected.delete(v.width);total+=v.total;passed+=v.passed;failed+=v.failed;}
 if(expected.size||total!==p.checks.total||passed!==p.checks.passed||failed!==p.checks.failed)return unknown('proof-count-summary-mismatch');
 if(!['mechanical-pass-review-pending','failed'].includes(p.status)||p.status==='mechanical-pass-review-pending'&&(run.conclusion!=='success'||failed!==0)||p.status==='failed'&&run.conclusion==='success')return unknown('proof-provider-result-contradiction');
 if(!Array.isArray(p.due)||p.due.length>4)return unknown('proof-due-count-invalid');
 const seen=new Set();for(const d of p.due){
  if(!keys(d,['url','title','publishedAt','bodySha256','imageSha256','viewports','bodyEvidence','canonicalMatched','titleMatched','bodyHeaderMatched','bodyProbesMatched','faqPairsMatched','imageHashMatched','heroCardSocialMatched'])||!publicUrl(d.url)||seen.has(d.url)||typeof d.title!=='string'||d.title.length<1||d.title.length>240||/[\r\n]/.test(d.title)||!time(d.publishedAt)||time(d.publishedAt)>observed||!hash(d.bodySha256)||!hash(d.imageSha256)||JSON.stringify(d.viewports)!=='[390,1440]'||d.bodyEvidence!=='reviewed-header-and-probes'||d.faqPairsMatched!==6||![d.canonicalMatched,d.titleMatched,d.bodyHeaderMatched,d.bodyProbesMatched,d.imageHashMatched,d.heroCardSocialMatched].every(v=>v===true))return unknown('proof-due-binding-invalid');
  seen.add(d.url);
 }
 return {status:p.status==='failed'?'failed':'observed-mechanical',reason:'Exact reported mechanical scope only; body header plus rendered probes is not an independent full live-body digest',scheduledCheckerVerified:p.status==='mechanical-pass-review-pending'&&run.event==='schedule',automaticPublicationVerified:false,browserMechanicalVerified:p.status==='mechanical-pass-review-pending',editorialApprovalVerified:false,observedAt:p.observedAt,sourceEvent:run.event,proof:p,provenance:{runUrl:run.html_url,jobUrl:job.html_url,checkRunUrl:c.html_url,sourceCommit:run.head_sha,noticeTitle:TITLE,noticeSha256:createHash('sha256').update(message).digest('hex')}};
}
async function getJson(fetcher,path){
 const r=await fetcher(API+path,{method:'GET',redirect:'error',headers:{Accept:'application/vnd.github+json'},signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error('public-github-http-'+r.status);
 if(Number(r.headers.get('content-length'))>65536)throw Error('public-github-response-too-large');
 let text='';if(r.body?.getReader){const reader=r.body.getReader();let size=0;const decoder=new TextDecoder();try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536){await reader.cancel();throw Error('public-github-response-too-large');}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}}
 else{text=await r.text();if(Buffer.byteLength(text)>65536)throw Error('public-github-response-too-large');}
 return JSON.parse(text);
}
export async function readLatestCheckerNotice({fetcher=fetch,now=Date.now(),previous=null}={}){
 if(time(previous?.nextReadAt)>now)return {...previous,polled:false,retained:true,status:time(previous.observedAt)&&now-time(previous.observedAt)<=5400000?previous.status:'unknown'};
 const base={polled:true,readAt:new Date(now).toISOString(),nextReadAt:new Date(now+1800000).toISOString()};
 try{
  const repository=await getJson(fetcher,'');const workflow=await getJson(fetcher,'/actions/workflows/'+WID);
  const list=await getJson(fetcher,'/actions/workflows/'+WID+'/runs?branch=main&per_page=3');
  if(!Array.isArray(list.workflow_runs)||list.workflow_runs.length>3)throw Error('invalid-run-list');
  const run=list.workflow_runs.find(r=>r.status==='completed'&&['schedule','push','workflow_dispatch'].includes(r.event));
  if(!run)return {...base,...unknown('no-completed-checker-run')};
  const jobs=await getJson(fetcher,'/actions/runs/'+run.id+'/jobs?per_page=20');if(jobs.total_count>20||!Array.isArray(jobs.jobs))throw Error('job-list-truncated');
  const candidates=jobs.jobs.filter(j=>j.name==='browser');if(candidates.length!==1)throw Error('browser-job-ambiguous');const job=candidates[0],prefix=API+'/check-runs/';
  if(!String(job.check_run_url).startsWith(prefix))throw Error('invalid-check-run-source');const id=job.check_run_url.slice(prefix.length);if(!/^\d+$/.test(id))throw Error('invalid-check-run-source');
  const checkRun=await getJson(fetcher,'/check-runs/'+id),annotations=await getJson(fetcher,'/check-runs/'+id+'/annotations?per_page=30');
  return {...base,...consumeCheckerNotice({repository,workflow,run,job,checkRun,annotations},{now})};
 }catch(e){return {...base,...unknown(String(e.message).replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,100)),retainedPrevious:previous?{observedAt:previous.observedAt,status:previous.status,provenance:previous.provenance}:null};}
}
