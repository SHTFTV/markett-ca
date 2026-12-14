import assert from 'node:assert/strict';
import status from '../../api/search-access.js';
import {status as project} from '../../api/search-worker.js';
import test from 'node:test';
test('worker persists a public-safe checkpoint, projects it, then retains it if credentials fail', async()=>{
const repo='fixture/fixture';
Object.assign(process.env,{GITHUB_TOKEN:'fictional',GITHUB_REPOSITORY:repo,WORKER_MODE:'worker',ONBOARDING_ENABLED:'false'});
for(const k of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','GOOGLE_ACCESS_TOKEN','BING_API_KEY']) delete process.env[k];
let state;
let counter=0,calls=[];
const response=x=>Response.json(x);
const original = global.fetch;
try {
global.fetch=async(url,o={})=>{
 url=String(url);calls.push([o.method||'GET',url]);
 if(url.includes('/git/ref/heads/'))return response({});
 if(url.includes('search-worker-state.json')){
   if(o.method==='PUT'){
    const data=JSON.parse(o.body);assert.equal(data.branch,'search-worker-state');
    if(counter)assert.equal(data.sha,String(counter));
    state=JSON.parse(Buffer.from(data.content,'base64').toString());
    return response({content:{sha:String(++counter)}});
   }
   if(url.includes('raw.githubusercontent.com')||o.headers?.Accept?.includes('raw'))return response(state);
   return state?response({content:Buffer.from(JSON.stringify(state)).toString('base64'),sha:String(counter)}):new Response(null,{status:404});
 }
 if(url.endsWith('/sites'))return response({siteEntry:[{siteUrl:'https://www.plowinstallations.com/',permissionLevel:'siteOwner'},{siteUrl:'sc-domain:unrelated.test',permissionLevel:'siteRestrictedUser'}]});
 if(url.endsWith('/sitemaps'))return response({});
 throw Error('unexpected '+url);
};
const read=async()=>await(await status.fetch(new Request('http://test.invalid/'))).json();
await import('./run.mjs?noAuth');
assert.equal((await read()).reason,'credentials-missing');
assert.equal(state.googleLease,null);
assert.equal(state.runtime.lease,null);
process.env.GOOGLE_ACCESS_TOKEN='example-private';
await import('./run.mjs?auth');
assert.equal(state.googleMonitor.status,'ok');
const s=await read();
assert.equal(s.fresh,true);
assert.equal(s.counts.sitemapRead,2);
assert.equal(s.sites.find(d=>d.domain==='plowinstallations.com').properties[0].sitemap.status,'none submitted');
assert.doesNotMatch(JSON.stringify(state),/unrelated.test|example-private/);
assert.equal((await project()).googleMonitor.snapshot.counts.totalProperties,2);
assert.equal(calls.filter(c=>c[1].endsWith('/sites')).length,1);
assert.equal(calls.filter(c=>c[0]==='PUT'&&!c[1].includes('github.com')).length,0);
delete process.env.GOOGLE_ACCESS_TOKEN;
await import('./run.mjs?blockedAgain');
assert.equal((await read()).fresh,false);
assert.equal((await read()).counts.totalProperties,2);
} finally { global.fetch=original; }
});
