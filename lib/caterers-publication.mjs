import {fromFeed,fromPage} from '../lib/pulse-check.mjs';
const site='caterers.tv', feed='https://caterers.tv/feed.xml';
let refresh;
async function read(url,signal){
 const res=await fetch(url,{signal,redirect:'error',headers:{Accept:'text/html, application/rss+xml, application/xml'}});
 if(res.status!==200)throw Error('Unavailable');
 const reader=res.body.getReader(), decoder=new TextDecoder();
 let text='',bytes=0;
 while(true){
  const {done,value}=await reader.read();
  if(done)break;
  bytes+=value.length;
  if(bytes>2097152){await reader.cancel();throw Error('Oversize');}
  text+=decoder.decode(value,{stream:true});
 }
 return text+decoder.decode();
}
async function check(){
 const signal=AbortSignal.timeout(4500),now=Date.now();
 const post=fromFeed(await read(feed,signal),feed,site,now)
  .filter(p=>p.at<=now && /^https:\/\/caterers\.tv\/journal\/[a-z0-9-]+\/$/.test(p.url))
  .sort((a,b)=>b.at-a.at)[0];
 if(!post)return null;
 const article=fromPage(await read(post.url,signal),post.url,site,now)
  .find(p=>p.url===post.url && Math.abs(p.at-post.at)<1000);
 if(!article)return null;
 return {url:post.url,title:article.title||post.title,publishedAt:new Date(article.at).toISOString(),verifiedAt:new Date().toISOString(),httpStatus:200,dateSource:'article-jsonld-datePublished',verification:'Same-site RSS and article publication dates agree.'};
}
export async function refreshCaterers(audit){
 if(!refresh||Date.now()-refresh.at>60000)refresh={at:Date.now(),result:check().catch(()=>null)};
 const latest=await refresh.result;
 if(!latest)return audit;
 return {...audit,rows:audit.rows.map(row=>{
  if(row.domain!==site||Date.parse(row.lastPublication?.publishedAt)>Date.parse(latest.publishedAt))return row;
  return {...row,lastPublication:latest,checkedAt:latest.verifiedAt,errors:[],blocker:null};
 })};
}