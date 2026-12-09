const at=v=>Number.isFinite(Date.parse(v))?Date.parse(v):0;
export function withCurrentVerification(overview,snapshot,receipts=[],now=Date.now()){
 const evidence=new Map(snapshot.rows.map(r=>[r.domain,r]));
 const manualPosts=new Map((snapshot.manualPublicationObservations??[]).map(p=>[p.domain,p]));
 const executions=new Map(receipts.map(r=>[r.domain,r]));
 const project=row=>{
  const observed=evidence.get(row.domain),execution=executions.get(row.domain);
  const next={...row,currentVerification:observed??null,editorialAudit:snapshot.editorialAudit?.results?.filter(r=>r.site===row.domain)??[]};
  if(observed&&at(observed.https.checkedAt)>=at(row.httpCheck?.at)){
   next.previousHttpCheck=row.httpCheck??null;
   next.httpCheck={at:observed.https.checkedAt,httpStatus:observed.https.status,requestSucceeded:observed.https.status===200,outcome:observed.https.status===200?'checked':'unknown-or-failed',source:'direct-https-manual-verification',trigger:'manual-request',finalUrl:observed.https.finalUrl,error:observed.https.error??null};
  }
  const manual=manualPosts.get(row.domain);
  if(manual&&at(manual.publishedAt)<=now&&at(manual.verifiedAt)<=now&&at(manual.publishedAt)>Math.max(at(row.lastPublication?.publishedAt),at(row.latestObservedPublication?.publishedAt))){
   next.retainedLastPublication=row.lastPublication??null;
   next.retainedLatestObservedPublication=row.latestObservedPublication??null;
   next.lastPublication=manual;
   next.latestObservedPublication=manual;
   next.manualPublicationObservation=manual;
   next.contentFreshness={...row.contentFreshness,publishedAt:manual.publishedAt,ageMinutes:Math.max(0,Math.floor((now-at(manual.publishedAt))/60000)),reason:'Exact manual publication verified; unattended ingestion and other retained faults remain separate.',reasonEvidenceAt:manual.verifiedAt};
  }
  const workflows=row.connectionState?.workflowInventory?.latestWorkflows??[];
  const scheduled=workflows.filter(w=>w.event==='schedule').sort((a,b)=>at(b.updatedAt)-at(a.updatedAt))[0]??null;
  next.automationEvidence={state:execution?.event==='schedule'&&execution?.automaticPublicationVerified===true&&at(execution.sourceTimestamp)>0&&now>=at(execution.sourceTimestamp)&&now-at(execution.sourceTimestamp)<86400000?'automatic-publication-verified':execution?.event==='workflow_dispatch'?'manual-run-observed':'unknown',
   latestRun:execution?{at:execution.lastRunAt,result:execution.status,event:execution.event,url:execution.runUrl,evidenceAt:execution.sourceTimestamp}:null,
   latestScheduledRun:execution?.event==='schedule'?{at:execution.lastRunAt,result:execution.status,url:execution.runUrl,evidenceAt:execution.sourceTimestamp}:scheduled?{at:scheduled.updatedAt,result:scheduled.conclusion??scheduled.status,url:scheduled.runUrl,evidenceAt:row.connectionState?.workflowInventory?.checkedAt}:null,
   scheduledPublishingVerified:execution?.event==='schedule'&&execution?.automaticPublicationVerified===true&&at(execution.sourceTimestamp)>0&&now>=at(execution.sourceTimestamp)&&now-at(execution.sourceTimestamp)<86400000,
   meaning:'Manual HTTPS and article checks do not establish an automatic publisher. Retained scheduled runs are dated; configuration and process liveness are separate.'};
  return next;
 };
 const rows=overview.rows.map(project),backlog=(overview.migrationBacklog??[]).map(project);
 const all=[...rows,...backlog];
 return {...overview,rows,migrationBacklog:backlog,currentVerification:{checkedAt:snapshot.checkedAt,executionMode:snapshot.executionMode,counts:snapshot.counts,searchRuntime:snapshot.searchRuntime,
  registryDomains:all.length,ownedRegistryUnion:snapshot.rows.length,automaticPublicationVerified:all.filter(r=>r.automationEvidence.scheduledPublishingVerified).length,
  latestScheduledRunsKnown:all.filter(r=>r.automationEvidence.latestScheduledRun).length,
  meaning:'Current direct observations across the complete retained registry union; Vercel operational scope and historical evidence remain separately labelled. No incidents cleared by a manual check.'}};
}
