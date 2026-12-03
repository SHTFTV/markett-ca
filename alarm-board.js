import {assessAlarm,alarmProblem,pacificTime,ageLabel} from './lib/alarm-board.mjs'
const host=document.getElementById('alarm-board-rows')
const el=(tag,text,parent)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;if(parent)parent.append(node);return node}
function render(board,now=Date.now()){
 host.replaceChildren()
 el('p','Checked '+(pacificTime(board.checkedAt)??'at an unknown time')+'. Each site uses its own interval. Phone delivery stays unproven.',host)
 for(const row of board.rows??[]){
  const facts={...row,checkedAt:row.checkedAt??board.checkedAt}
  const result=assessAlarm(facts,now)
  const line=el('article','',host)
  line.className='alarm-row'
  const site=el(row.siteUrl?'a':'strong',row.site,line)
  if(row.siteUrl)site.href=row.siteUrl
  const light=el('span',result.light==='green'?'Green':result.light==='yellow'?'Yellow':'Red',line)
  light.className='alarm-light '+result.light
  el('p',row.cadence,line)
  const clock=row.publishedAt?pacificTime(row.publishedAt):'Not a publication clock'
  const time=el('time',clock??'Publication time unknown',line)
  if(row.publishedAt)time.dateTime=row.publishedAt
  el('span',row.publishedAt?ageLabel(result.ageSeconds)??'Age unknown':'Not a publication clock',line)
  const fig=el('div','',line)
  if(typeof row.imageUrl==='string'&&row.imageUrl.startsWith('https://')){
   const link=el('a','',fig)
   link.href=row.publicationUrl||row.imageUrl
   const img=el('img','',link)
   img.src=row.imageUrl
   img.alt=row.imageAlt||row.site
   img.className='alarm-thumb'
  }else el('span','No public image',fig)
  const problem=el('p',alarmProblem(facts,result),line)
  if(row.proofUrl){problem.append(document.createTextNode(' '));const proof=el('a',row.proofLabel||'Proof',problem);proof.href=row.proofUrl}
 }
}
async function load(){
 if(!host)return
 try{
  const response=await fetch('/alarm-board.json',{cache:'no-store'})
  if(!response.ok)throw new Error('status '+response.status)
  const board=await response.json()
  const draw=()=>render(board)
  draw()
  setInterval(draw,30000)
 }catch{host.textContent='Alarm board failed to load. No healthy publisher is assumed.'}
}
load()
