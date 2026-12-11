import {getInventory} from './vercel-inventory.js';
import {activity} from './publication-activity.js';
import {registry} from './registry-data.js';
import {productionSites} from '../lib/vercel-inventory.mjs';
import {projectCoverage} from '../lib/project-coverage.mjs';
import {withPublicationQuotas} from '../lib/publication-quotas.mjs';
export default {async fetch(request){
 if(request.method!=='GET')return new Response('Method not allowed',{status:405});
 try{
  const [inventory,live]=await Promise.all([getInventory(),activity(fetch,{limit:5000})]);
  const bindings=new Set(productionSites({projects:inventory.projects}).map(s=>s.domain)),routes=new Map((inventory.routeChecks??[]).map(r=>[r.domain,r]));
  const all=registry.map(r=>({domain:r.domain})),working=r=>bindings.has(r.domain)&&routes.get(r.domain)?.vercelRouteVerified===true&&routes.get(r.domain)?.httpStatus===200;
  const view=withPublicationQuotas({rows:all.filter(working),migrationBacklog:all.filter(r=>!working(r))},live.events);
  return Response.json({schemaVersion:1,checkedAt:new Date().toISOString(),projectCoverage:projectCoverage(inventory,view),publicationQuotas:view.publicationQuotas,receiptCoverage:{archiveConnected:live.archive.connected,sources:live.sources,definition:'Existing public receipt/collector and archive. A fresh read is not an automatic publisher execution.'}},{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return Response.json({error:'Project/publication coverage unavailable; no healthy or zero-count state inferred.'},{status:503});}
}};
