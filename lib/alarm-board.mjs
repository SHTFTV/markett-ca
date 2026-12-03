const PACIFIC='America/Los_Angeles'
const RED_REASONS=new Set(['publisher-hard-disabled','scheduled-run-skipped','freshness-check-stale','source-commit-empty','overdue-red','publication-time-missing'])

export function durationLabel(seconds){
 if(!Number.isFinite(seconds)||seconds<0)return 'its limit'
 if(seconds%86400===0){const days=seconds/86400;return days+' day'+(days===1?'':'s')}
 if(seconds%3600===0){const hours=seconds/3600;return hours+' hour'+(hours===1?'':'s')}
 if(seconds%60===0){const minutes=seconds/60;return minutes+' minute'+(minutes===1?'':'s')}
 return seconds+' seconds'
}

export function pacificTime(value){
 const time=Date.parse(value??'')
 if(!Number.isFinite(time))return null
 return new Intl.DateTimeFormat('en-US',{timeZone:PACIFIC,dateStyle:'medium',timeStyle:'short'}).format(new Date(time))+' Pacific'
}

export function ageLabel(seconds){
 if(!Number.isFinite(seconds))return null
 const future=seconds<0
 let left=Math.abs(Math.floor(seconds))
 const days=Math.floor(left/86400);left%=86400
 const hours=Math.floor(left/3600);left%=3600
 const minutes=Math.floor(left/60)
 const parts=[]
 if(days)parts.push(days+' day'+(days===1?'':'s'))
 if(hours)parts.push(hours+' hour'+(hours===1?'':'s'))
 if(minutes||!parts.length)parts.push(minutes+' minute'+(minutes===1?'':'s'))
 return future?parts.join(' ')+' in the future':parts.join(' ')
}

export function assessAlarm(row={},now=Date.now()){
 if((row.kind??'site')==='phone')return {light:'red',ageSeconds:null,content:'phone',reasons:['phone-receiver-not-configured'],freshnessCheckStale:false}
 const interval=row.intervalSeconds
 const redAfter=Number.isFinite(row.redAfterSeconds)?row.redAfterSeconds:Number.isFinite(interval)?interval*2:null
 const published=Date.parse(row.publishedAt??'')
 const ageSeconds=Number.isFinite(published)?Math.floor((now-published)/1000):null
 let content='missing'
 if(!Number.isFinite(interval))content='not-a-feed-clock'
 else if(ageSeconds==null||ageSeconds<0)content='missing'
 else if(ageSeconds<interval)content='inside'
 else if(redAfter!=null&&ageSeconds<redAfter)content='yellow-band'
 else content='red-band'
 const checked=Date.parse(row.checkedAt??'')
 const freshnessCheckStale=row.freshnessCheckStale===true||(Number.isFinite(row.freshnessMaxAgeSeconds)&&Number.isFinite(checked)&&(now-checked)/1000>row.freshnessMaxAgeSeconds)
 const reasons=[]
 if(row.publisherHardDisabled===true)reasons.push('publisher-hard-disabled')
 if(row.scheduledRunSkipped===true)reasons.push('scheduled-run-skipped')
 if(freshnessCheckStale)reasons.push('freshness-check-stale')
 if(row.sourceCommitEmpty===true)reasons.push('source-commit-empty')
 if(content==='red-band')reasons.push('overdue-red')
 if(content==='missing')reasons.push('publication-time-missing')
 if(content==='yellow-band')reasons.push('overdue-yellow')
 if(row.pictureCheckNotAutomated===true)reasons.push('picture-check-not-automated')
 const red=reasons.some(reason=>RED_REASONS.has(reason))
 const yellow=!red&&reasons.some(reason=>reason==='overdue-yellow'||reason==='picture-check-not-automated')
 return {light:red?'red':yellow?'yellow':'green',ageSeconds,content,reasons,freshnessCheckStale,redAfter}
}

export function alarmProblem(row,result){
 if((row.kind??'site')==='phone')return 'receiver is not configured; the board is the alarm; a chat transcript is not delivery.'
 const blocking=result.reasons.some(reason=>reason!=='picture-check-not-automated')
 if(row.pictureCheckNotAutomated===true&&!Number.isFinite(row.intervalSeconds)&&!blocking)return 'Vest check is not automated.'
 const parts=[]
 if(row.publisherHardDisabled===true)parts.push('the GitHub publisher is hard-disabled (if: false)')
 if(row.scheduledRunSkipped===true)parts.push('the scheduled run completed as skipped')
  if(row.sourceCommitEmpty===true)parts.push(result.content==='inside'?'the catalog sourceCommit is empty, which is red even though a video is inside the ingest interval':'the catalog sourceCommit is empty')
 if(result.freshnessCheckStale)parts.push('the freshness check itself is stale')
 const redAfter=result.redAfter??(Number.isFinite(row.intervalSeconds)?row.intervalSeconds*2:null)
 if(result.content==='red-band')parts.push('the last real publication is past '+durationLabel(redAfter))
 else if(result.content==='yellow-band')parts.push('the last real publication is past '+durationLabel(row.intervalSeconds)+' and not yet past '+durationLabel(redAfter))
 else if(result.content==='missing')parts.push('no real publication time was found')
 if(!parts.length)return 'The last real publication is inside this site’s interval and the publisher is not hard-disabled.'
 return parts[0].charAt(0).toUpperCase()+parts[0].slice(1)+(parts.length>1?', and '+parts.slice(1).join(', and '):'')+'.'
}
