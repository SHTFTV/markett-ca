import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {checkAll} from './lib/pulse-check.mjs';
const script=readFileSync(new URL('./command-center.html',import.meta.url),'utf8').split('<script>')[1].split('</script>')[0];
const elements={};
const el=id=>elements[id]??={value:id==='period'?'30':id==='show'?'all':'',options:[],querySelector:()=>({}),querySelectorAll:()=>[]};
const context={document:{getElementById:el,addEventListener(){}},window:{},AbortController,AbortSignal,setInterval(){},clearTimeout,setTimeout,fetch:async()=>({ok:false})};
runInNewContext(script,context);
test('GoDaddy CSV and currency isolation',()=>{
 const parse=(s,c='USD')=>context.parseGD(s,new Set(['example.org']),c,'2026-01-01');
 const header='Domain,Estimated Value\n';
 assert.equal(parse(header+'Example.org,"$1,230"\nother.org,100')['example.org'].amount,1230);
 assert.throws(()=>parse(header+'example.org,<$100'));
 assert.throws(()=>parse(header+'example.org,C$99'));
 assert.throws(()=>parse(header+'example.org,99\nexample.org,88'));
 assert.equal(parse(header+'example.org,C$99','CAD')['example.org'].currency,'CAD');
});
test('ops, growth and investor rendering',()=>{
 runInNewContext(`display({checkedAt:'2026-12-01',sites:[{domain:'example.org',up:true,light:'green',schemaTypes:['Thing']}],totals:{sites:1,up:1,grey:0,red:0,yellow:0,postsLast24h:1}})`,context);
 assert.match(el('groups').innerHTML,/example.org/);
 runInNewContext("mode='growth'; proof()",context);
 assert.match(el('records').innerHTML,/Clean sitemap/);
 runInNewContext("mode='investor'; proof()",context);
 assert.match(el('metrics').innerHTML,/Pending/);
 assert.match(el('metrics').innerHTML,/\$0 \/ \$0/);
});
test('pulse completion counts and structured data',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response('<html><script type="application/ld+json">{"@type":"Article"}</script><p>News</p></html>'));
 const ticks=[];
 const data=await checkAll({sites:['example.org','example.net'].map(domain=>({domain,everyMinutes:60}))},{onProgress:(n,total)=>ticks.push([n,total])});
 assert.deepEqual(ticks,[[1,2],[2,2]]);
 assert.deepEqual(data.sites[0].schemaTypes,['Article']);
});