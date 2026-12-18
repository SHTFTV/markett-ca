// Only construct public URLs for routes with a known publication contract.
const routes = new Map([
  ['snowplow.tv','/'],['snowremoval.tv','/'],['snowremovalmarketing.com','/blog/'],
  ['plowinstallations.com','/guides/'],['videographers.io','/blog/'],
  ['plowwow.com','/blog/'],['weddings.io','/blog/'],['insurancebrokers.io','/blog/']
]);
const pacific = 'America/Los_Angeles';
const day = ms => new Date(ms).toLocaleDateString('sv-SE',{timeZone:pacific});
const addDays = (ymd,n) => new Date(Date.parse(ymd)+86400000*n).toISOString().slice(0,10);
const validSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function scheduleFor(r,now) {
  if (!r.everyMinutes || r.uptimeOnly || r.sleeping) return;
  if(r.editionHoursPT){
    const today=day(now);
    const clock=new Intl.DateTimeFormat('en-GB',{timeZone:pacific,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
    const [h,m]=clock.split(':').map(Number);
    const slots=r.editionHoursPT;
    const done=r.postsTodayPT;
    const filled=done>=slots.length;
    const due=filled?slots[0]:slots[done];
    const late=filled?0:(h-due)*60+m;
    r.nextTarget=done+' / '+slots.length+' today · '+(late>0?'Due since ':'Next ')+(filled?addDays(today,1)+' ':'')+String(due).padStart(2,'0')+':00 PT';
    r.overdueMinutes=Math.max(0,late);
    if(r.up)r.light=late>60?'red':late>0?'yellow':r.lastPost?'green':'grey';
    return;
  }
  // The festival's 30 vendor calls run Dec 19 through Jan 17 at 07:05 PT.
  // Show tomorrow's first slot after the Dec 18 launch, then revert to site config.
  const festival = r.domain==='livingwellfestivals.com' &&
    day(now)>='2026-12-18' && day(now)<='2027-01-17';
  if (festival) {
    r.everyMinutes=1440;
    r.target='Daily at 07:05 PT through Jan 17, 2027 · festival vendors';
  }
  // Mirror the native Videographers worker's next_date rule. Its finished
  // reserve is distinct from the shared writer queue and Drive source files.
  const videographers = r.domain === 'videographers.io';
  if (videographers) {
    const count = r.stock?.reserve ? r.stock.count : null;
    const known = Number.isSafeInteger(count) && count >= 0;
    r.everyMinutes = known && count > 40 ? 1440 : 10080;
    if (!known) r.target = 'Reserve unconfirmed · weekly estimate until the next stock check';
  }
  const last = r.lastPost;
  if (!last) return;
  if (!videographers && r.everyMinutes===1440 && routes.has(r.domain) && last.at && r.up) {
    // Cadence and exact URL delivery are separate checks. A different live
    // article can meet the deadline while a claimed release still returns 404.
    const due = Date.parse(last.at) + 86400000;
    if (!Number.isFinite(due)) return;
    const when = new Date(due).toLocaleString('en-CA',{timeZone:pacific,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
    r.nextTarget = (now>due?'Daily post overdue since ':'On schedule · next due ')+when+' PT';
    return;
  }
  if (r.everyMinutes===10080 || festival || videographers) {
    const from = last.date || (last.at && day(Date.parse(last.at)));
    if (!from) return;
    const period = r.everyMinutes/1440;
    const next = addDays(from,period);
    const due = festival && next<'2026-12-19' ? '2026-12-19' : next;
    const today = day(now);
    const late = (Date.parse(today)-Date.parse(due))/86400000;
    r.dueDatePT=due;
    r.nextTarget=(late>0?'Missed ':late===0?'Due today · ':'Due ')+due+' PT';
    if(festival) {
      if(due>'2027-01-17') r.nextTarget='Final daily slot covered · weekly cadence resumes Jan 18 PT';
      else {
        const minutes=Math.floor((now-Date.parse(due+'T07:05:00-08:00'))/60000);
        r.nextTarget=(minutes>0?'Overdue since ':'Due ')+due+' 07:05 PT';
        r.overdueMinutes=Math.max(0,minutes);
        if(r.up)r.light=minutes>60?'red':minutes>0?'yellow':'green';
        return;
      }
    }
    r.overdueMinutes=late>0?late*1440:null;
    const redAfterDays = videographers ? Math.max(2, period) : period;
    if(r.up)r.light=late<=0?'green':late<redAfterDays?'yellow':'red';
  } else if (r.domain==='industryarmymarketing.com' && last.at) {
    const at=Date.parse(last.at)+r.everyMinutes*60000;
    r.nextTarget=(now>at?'Due since ':'Eligible ')+new Date(at).toLocaleString('en-CA',{timeZone:pacific,month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+' PT';
  }
}

export function expectedURL(site,slug) {
  if(!routes.has(site)||!validSlug.test(slug)||slug.length>220)return null;
  const host=['plowinstallations.com','plowwow.com'].includes(site)?'www.'+site:site;
  return 'https://'+host+routes.get(site)+slug+(['videographers.io','plowwow.com'].includes(site)?'':'/');
}
function matches(href,expected) {
  try {
    const a=new URL(href,expected),b=new URL(expected);
    return a.origin===b.origin && a.pathname.replace(/\/$/,'')===b.pathname.replace(/\/$/,'');
  }catch{return false}
}
const plowWowFallbacks = new Set(['/images/wow-approved-crew.webp','/blog-images/plowwow-winter-walkway.jpg']);
function usesPlowWowFallback(html,url) {
  const image=(html.match(/<meta\b[^>]*>/gi)||[]).find(tag=>/\sproperty\s*=\s*["']og:image["']/i.test(tag));
  const src=image?.match(/\scontent\s*=\s*["']([^"']+)["']/i)?.[1];
  if (!src) return false;
  try { return plowWowFallbacks.has(new URL(src,url).pathname); }
  catch { return false; }
}
export async function inspectRelease(row,get) {
  const url=expectedURL(row.site,row.slug);
  if(!url)return {status:'unverified'};
  try {
    const res=await get(url,7000);
    const result={url,http:res.status,status:'unverified'};
    if ([404,410].includes(res.status))return {...result,status:'missing'};
    if(res.status!==200)return result;
    const html=res.text;
    const link=(html.match(/<link\b[^>]*>/gi)||[]).find(x=>/\brel=["']canonical["']/i.test(x));
    const canonical=link?.match(/\bhref=["']([^"']+)["']/i)?.[1];
    const heading=html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]?.replace(/<[^>]*>/g,'').trim();
    if(!matches(res.url,url) || (canonical && !matches(canonical,url)) || /^(article not found|page not found|404)\b/i.test(heading||''))return {...result,status:'missing'};
    const copy=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
    if(canonical && heading && copy.length>=500){
      result.status='live';
      if(row.site==='plowwow.com' && usesPlowWowFallback(html,url))result.needsCover=true;
    }
    return result;
  } catch { return {url,status:'unverified'} }
}

export async function watchReleases(sites,now,endpoint,key,get) {
  const names=sites.map(s=>s.domain).filter(d=>routes.has(d));
  if(!names.length)return {};
  const since=new Date(now-86400000).toISOString();
  const url=new URL('posts',endpoint);
  url.searchParams.set('select','site,slug,published_at');
  url.searchParams.set('site','in.('+names.join(',')+')');
  url.searchParams.set('status','eq.published');
  url.searchParams.append('published_at','gte.'+since);
  url.searchParams.append('published_at','lte.'+new Date(now).toISOString());
  url.searchParams.set('order','published_at.desc');
  url.searchParams.set('limit','65');
  try {
    const res=await fetch(url.href,{headers:{apikey:key},signal:AbortSignal.timeout(8000)});
    if(!res.ok)return null;
    const rows=await res.json();
    if(!Array.isArray(rows)||rows.length>64)return null;
    const out=Object.fromEntries(names.map(d=>[d,[]]));
    const unique=new Map();
    for(const row of rows)if(names.includes(row.site))unique.set(row.site+'/'+row.slug,row);
    const work=[...unique.values()];
    await Promise.all(Array.from({length:Math.min(8,work.length)},async()=>{
      while(work.length){
        const row=work.pop();
        out[row.site].push(await inspectRelease(row,get));
      }
    }));
    return out;
  }catch{return null}
}

export function applyChecks(r,checks) {
  if(!routes.has(r.domain))return;
  const items=checks?.[r.domain]||[];
  const missing=items.filter(x=>x.status==='missing');
  const verified=items.filter(x=>x.status==='live').length;
  const expected=Math.max(items.length,r.written?.last24h||0);
  r.releaseCheck={verified,expected,items,available:!!checks};
  if(items.some(x=>x.status==='live' && x.needsCover)){
    r.releaseCheck.needsCover=true;
    r.problems.push('Live · needs a story-specific cover');
  }
  if(missing.length){
    r.writtenNotLive=true;
    r.light='red';
    const source = r.domain === 'videographers.io' ? 'Shared writer · ' : '';
    r.problems.unshift(source+'Missing article or wrong destination · '+missing.length+' of '+expected);
  }else if(!checks || verified<expected){
    if(r.light==='green')r.light='grey';
    r.problems.unshift('Article verification incomplete · '+verified+' of '+expected+' confirmed');
  }
}
