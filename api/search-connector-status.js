import {readConnectorEvidence} from '../lib/search-connector-evidence.mjs';
export default {async fetch(request){if(request.method!=='GET')return new Response('Method not allowed',{status:405});const data=await readConnectorEvidence();return Response.json(data??{status:'unavailable',sites:[],healthFingerprint:null},{status:data?200:503,headers:{'Cache-Control':'no-store'}});}};
