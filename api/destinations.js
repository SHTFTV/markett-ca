import links from '../destination-links.json' with {type:'json'}
import config from '../lib/pulse-sites.json' with {type:'json'}
import {registry} from '../destination-board.js'

// Public projection only. Do not join tokens, account IDs or private client data.
export default {fetch(request) {
  if(request.method!=='GET')return new Response(null,{status:405,headers:{Allow:'GET'}})
  const params=new URL(request.url).searchParams
  const scope=params.get('scope')||'all'
  if(!['talc','markett','all'].includes(scope))return Response.json({error:'Unknown scope'},{status:400})
  const assets=registry(links,{sites:config.sites.map(({domain})=>({domain}))},{})
    .filter(x=>scope==='all'||x.usages.some(u=>u.scope===scope))
    .map(x=>({...x,usages:x.usages.filter(u=>scope==='all'||u.scope===scope)}))
  return Response.json({schemaVersion:1,scope,assets},{headers:{'Cache-Control':'public, max-age=0, s-maxage=60, must-revalidate'}})
}}
