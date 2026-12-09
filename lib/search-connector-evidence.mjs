const stamp=v=>Number.isFinite(Date.parse(v))?Date.parse(v):0;
const count=v=>Number.isInteger(v)&&v>=0;
export function projectConnectorEvidence(raw,now=Date.now()){
 if(raw?.schemaVersion!==1||!Array.isArray(raw.sites)||!stamp(raw.observedAt)||stamp(raw.observedAt)>now+60000||!/^[a-f0-9]{64}$/.test(raw.healthFingerprint??''))throw Error('Invalid connector evidence');
 return {observedAt:raw.observedAt,healthFingerprint:raw.healthFingerprint,executionProvider:'codex-desktop-heartbeat',requiresRunningAppAndComputer:true,counts:raw.counts,stale:now-stamp(raw.observedAt)>7200000,sites:raw.sites.map(r=>({domain:r.domain,checkedAt:r.checkedAt,gsc:{canonicalCoveredByReadableProperty:r.gsc?.canonicalCoveredByReadableProperty,readablePropertyPresent:r.gsc?.readablePropertyPresent,status:r.gsc?.status,sitemapsCheckedAt:r.gsc?.sitemapsCheckedAt,processedZeroErrorSitemapPresent:r.gsc?.processedZeroErrorSitemapPresent,sitemapEvidence:(r.gsc?.sitemapEvidence??[]).map(s=>({path:s.path,status:s.status,discoveredPages:s.discoveredPages,errors:s.errors,warnings:s.warnings,isPending:s.isPending,lastDownloaded:s.lastDownloaded,source:s.source})),indexingReport:r.gsc?.officialConsoleReportAccessVerified&&count(r.gsc?.indexing?.sitewideIndexedCount)&&stamp(r.gsc?.indexing?.reportCheckedAt)&&stamp(r.gsc?.indexing?.dataLastUpdated)?{indexedPages:r.gsc.indexing.sitewideIndexedCount,notIndexedPages:r.gsc.indexing.sitewideNotIndexedCount,dataLastUpdated:r.gsc.indexing.dataLastUpdated,scope:r.gsc.indexing.scope,checkedAt:r.gsc.indexing.reportCheckedAt,reasons:r.gsc.indexing.reasons,evidenceUrl:r.gsc.indexing.evidenceUrl}:null,inspections:(r.gsc?.indexing?.inspections??[]).map(s=>({inspectionUrl:s.inspectionUrl,checkedAt:s.checkedAt,verdict:s.verdict,coverageState:s.coverageState,googleCanonical:s.googleCanonical,userCanonical:s.userCanonical}))},bing:{status:r.bing?.status,checkedAt:r.bing?.checkedAt,registered:r.bing?.registered,registeredScope:r.bing?.registeredScope,verified:r.bing?.verified,siteUrl:r.bing?.siteUrl,sitemapStatus:r.bing?.sitemapStatus,sitemapEvidence:r.bing?.sitemapEvidence,indexedCount:r.bing?.indexedCount,indexedCountScope:r.bing?.indexedCountScope,evidenceUrls:r.bing?.evidenceUrls,source:r.bing?.source},aliasCheck:r.https?.aliasCheck??null}))};
}
export async function readConnectorEvidence(fetcher=fetch){
 try{const r=await fetcher('https://api.github.com/repos/SHTFTV/markett-ca/contents/search-connector-evidence.json?ref=search-worker-state',{headers:{Accept:'application/vnd.github.raw+json'},cache:'no-store',signal:AbortSignal.timeout(7000)});if(!r.ok)return null;return projectConnectorEvidence(await r.json());}catch{return null;}
}
export function withConnectorEvidence(view,evidence){
 if(!evidence)return {...view,searchConnectorImport:{status:'unavailable',meaning:'Retained dated evidence shown; state-branch connector handoff has not been read.'}};
 const observations=new Map(evidence.sites.map(r=>[r.domain,r]));
 const merge=row=>{
  const r=observations.get(row.domain);if(!r)return row;const out={...row,searchConnectorObservation:{checkedAt:r.checkedAt,stale:evidence.stale}};
  if(stamp(r.checkedAt)>=stamp(row.gsc?.ownershipCheckedAt??row.gsc?.checkedAt)&&r.gsc.status!=='held-never-execute'){
   out.gsc={...row.gsc,checkedAt:r.checkedAt,ownershipCheckedAt:r.checkedAt,propertyVerified:r.gsc.canonicalCoveredByReadableProperty===true,status:r.gsc.canonicalCoveredByReadableProperty===true?'verified':r.gsc.status,searchStatus:{...row.gsc?.searchStatus,label:r.gsc.canonicalCoveredByReadableProperty===true?'Verified':r.gsc.readablePropertyPresent?'Hostname mismatch':'Setup pending',lastCheckAt:r.checkedAt,color:r.gsc.canonicalCoveredByReadableProperty===true?'green':'yellow'}};
  }
  if(stamp(r.gsc.sitemapsCheckedAt)>=stamp(row.gsc?.sitemapCurrent?.checkedAt)&&stamp(r.gsc.sitemapsCheckedAt)){
   const successful=r.gsc.processedZeroErrorSitemapPresent===true||r.gsc.sitemapEvidence.some(s=>s.status==='Success'&&!s.isPending);
   out.gsc={...(out.gsc??row.gsc),sitemapCurrent:{status:successful?'processed-sitemap-present':'reported-errors-or-pending',checkedAt:r.gsc.sitemapsCheckedAt,records:r.gsc.sitemapEvidence}};
   const single=r.gsc.sitemapEvidence.length===1?r.gsc.sitemapEvidence[0]:null;
   if(single?.status==='Success'&&count(single.discoveredPages))out.gsc={...out.gsc,historicalSitemap:row.gsc?.sitemap,sitemap:{...row.gsc?.sitemap,status:'Success',url:single.path,discoveredPages:single.discoveredPages,checkedAt:r.gsc.sitemapsCheckedAt}};
  }
  const report=r.gsc.indexingReport;
  if(report&&stamp(report.checkedAt)<=Date.now()+60000&&stamp(report.checkedAt)>=stamp(row.gsc?.indexing?.checkedAt??row.gsc?.indexing?.observedAt)){
   out.gsc={...(out.gsc??row.gsc),historicalIndexing:row.gsc?.indexing,indexing:{status:'official-property-report',indexedPages:report.indexedPages,notIndexedPages:count(report.notIndexedPages)?report.notIndexedPages:null,dataLastUpdated:report.dataLastUpdated,checkedAt:report.checkedAt,scope:report.scope,reasons:report.reasons,evidenceUrl:report.evidenceUrl,source:'Official authenticated GSC Page indexing report',meaning:'Dated whole-property report; not an instantaneous count or a sum of URL samples.'}};
  }
  const samples=r.gsc.inspections.filter(s=>stamp(s.checkedAt)&&stamp(s.checkedAt)<=Date.now()+60000);
  if(samples.length){
   const current=(out.gsc??row.gsc)?.indexing;
   if(current?.status==='official-property-report')out.gsc={...(out.gsc??row.gsc),indexing:{...current,samples}};
   else if(Math.max(...samples.map(s=>stamp(s.checkedAt)))>=stamp(current?.checkedAt??current?.observedAt))out.gsc={...(out.gsc??row.gsc),historicalIndexing:current,indexing:{status:'url-samples-only',indexedPages:null,checkedAt:samples.map(s=>s.checkedAt).sort().at(-1),samples,meaning:'URL inspection samples do not establish sitewide indexed totals.'}};
  }
  if(stamp(r.bing.checkedAt)&&stamp(r.bing.checkedAt)>=stamp(row.bing?.checkedAt)){
   if(r.bing.status==='verified-report-access'&&r.bing.verified===true){
    out.bing={...row.bing,historicalOwnership:row.bing,property:r.bing.siteUrl??row.bing?.property,propertyVerified:true,status:'verified',checkedAt:r.bing.checkedAt,ownershipCheckedAt:r.bing.checkedAt,ownershipSource:'Official authenticated Bing report access',sitemapCurrent:{status:r.bing.sitemapStatus??'unknown',checkedAt:r.bing.checkedAt,records:r.bing.sitemapEvidence??[]},searchStatus:{...row.bing?.searchStatus,label:'Verified · manual report',color:'green',lastCheckAt:r.bing.checkedAt,reason:'Authenticated official Bing report read. Native/API authorization remains separate.',nextAction:'Retain dated reports; continue bounded inventory checks.'}};
    const single=r.bing.sitemapEvidence?.length===1?r.bing.sitemapEvidence[0]:null;
    if(single?.status==='Success')out.bing={...out.bing,historicalSitemap:row.bing?.sitemap,sitemap:{...row.bing?.sitemap,status:'Success',url:single.path,discoveredUrls:count(single.discoveredUrls)?single.discoveredUrls:null,lastCrawled:single.lastCrawled,checkedAt:r.bing.checkedAt}};
    if(count(r.bing.indexedCount))out.bing.indexing={status:'official-site-explorer-report',indexedPages:r.bing.indexedCount,checkedAt:r.bing.checkedAt,scope:r.bing.indexedCountScope,evidenceUrls:r.bing.evidenceUrls,source:r.bing.source};
   }else if(r.bing.registered===true&&r.bing.verified===false){
    out.bing={...row.bing,historicalOwnership:row.bing,propertyVerified:false,status:'not-verified',checkedAt:r.bing.checkedAt,ownershipCheckedAt:r.bing.checkedAt,ownershipSource:'Explicit Not verified label in official Bing account',searchStatus:{...row.bing?.searchStatus,label:'Not verified',color:'yellow',lastCheckAt:r.bing.checkedAt,reason:'Property is listed but explicitly marked Not verified in the inspected account.',nextAction:'Complete an individually authorized verification method.'}};
   }else if(r.bing.status==='unknown-access-blocked')out.bing={...row.bing,propertyVerified:null,status:'unknown-access-blocked',checkedAt:r.bing.checkedAt,searchStatus:{...row.bing?.searchStatus,label:'Access unknown',color:'yellow',lastCheckAt:r.bing.checkedAt}};
   else out.bing={...row.bing,accountInventory:{listed:r.bing.registered,checkedAt:r.bing.checkedAt,scope:r.bing.registeredScope,status:r.bing.status},meaning:'Inventory observation does not establish a new ownership verdict or sitewide indexed count.'};
  }
  if(r.aliasCheck&&stamp(r.aliasCheck.checkedAt)>=stamp(row.searchAliasCheck?.checkedAt))out.searchAliasCheck=r.aliasCheck;
  return out;
 };
 const rows=view.rows.map(merge),backlog=(view.migrationBacklog??[]).map(merge),allRows=[...rows,...backlog];
 const verified=(list,engine)=>list.filter(r=>r[engine]?.propertyVerified===true).length;
 const searchCounts={...(view.productionScope?.searchCounts??{}),gscVerified:verified(rows,'gsc'),bingVerified:verified(rows,'bing'),gscHostMismatch:rows.filter(r=>r.gsc?.status==='hostname-mismatch').length,gscPending:rows.filter(r=>r.gsc?.propertyVerified!==true).length,bingPending:rows.filter(r=>r.bing?.propertyVerified!==true).length};
 const attached=allRows.filter(r=>r.vercelProductionBinding),attachedSearchCounts={gscVerified:verified(attached,'gsc'),bingVerified:verified(attached,'bing')};
 const bingReports=evidence.sites.filter(r=>r.bing.status==='verified-report-access'&&r.bing.verified===true);
 const connectorBingAccess={status:bingReports.length?'manual-authenticated-reports':'unknown-access-blocked',checkedAt:bingReports.map(r=>r.bing.checkedAt).filter(Boolean).sort().at(-1)??null,accountSitesListed:evidence.counts?.bingAccountSitesListed??null,explicitlyNotVerified:evidence.counts?.bingAccountExplicitlyNotVerified??null,reportsRead:bingReports.length,connectorApiConfigured:false,stale:evidence.stale};
 const search={...view.search,...searchCounts,ownershipVerified:searchCounts.gscVerified,indexCoverageKnownSites:allRows.filter(r=>r.gsc?.indexing?.status==='official-property-report'&&count(r.gsc.indexing.indexedPages)).length,connectorBingAccess};
 const productionScope=view.productionScope?{...view.productionScope,searchCheckedAt:evidence.observedAt,searchCounts,attachedSearchCounts}:view.productionScope;
 return {...view,rows,migrationBacklog:backlog,search,productionScope,searchConnectorImport:{status:'imported',healthFingerprint:evidence.healthFingerprint,observedAt:evidence.observedAt,stale:evidence.stale,counts:evidence.counts,executionProvider:evidence.executionProvider,requiresRunningAppAndComputer:true,meaning:'Desktop connector evidence; native cloud runtime and approval holds remain separate.'}};
}
