import test from 'node:test'
import assert from 'node:assert/strict'
import api from './api/destinations.js'
import {registry} from './destination-board.js'
const get=(q='',method='GET')=>api.fetch(new Request('https://markett.ca/api/destinations'+q,{method}))
test('scopes are projections of a single public catalog',async()=>{
 const all=(await get().json()).assets
 const talc=(await get('?scope=talc').json()).assets
 console.log('all',all.length,'TALC',talc.length)
 assert.equal(new Set(all.map(x=>x.url)).size,all.length)
 assert.ok(talc.length && talc.every(x=>all.some(y=>y.url===x.url)&&x.usages.every(u=>u.scope==='talc')))
 assert.ok(talc.some(x=>x.shared))
 assert.ok(all.some(x=>x.url==='https://approvedhomeloans.ca/areas/richmond/'))
 assert.ok(!talc.some(x=>x.domain==='approvedhomeloans.ca'))
 assert.equal(get('?scope=admin').status,400)
 assert.equal(get('','POST').status,405)
 assert.equal(registry(all,null,{}).length,all.length)
})
test('deduplicate variants and retain distinct videos without exposing arbitrary query data',()=>{
 const urls=['https://example.org/?utm_source=mail','https://example.org/#a','javascript:alert(1)','https://user:pwd@example.org/','https://example.org/?token=x','https://www.youtube.com/watch?v=a','https://www.youtube.com/watch?v=b']
 const rows=registry(urls.map(url=>({url,usages:[{scope:'talc',client:'Sample',type:'Profile'}]})),{sites:[{domain:'example.org',lastPost:{url:'https://other.org/'}}]}, {})
 assert.equal(rows.length,3)
 assert.ok(rows[0].shared)
 assert.equal(rows[0].http,undefined)
})
