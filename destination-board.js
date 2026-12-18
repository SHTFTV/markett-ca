// Only public links and existing public evidence enter this view.
export function registry(links, pulse, search) {
  const assets = new Map()
  function add(raw, usage, check = {}) {
    let u
    try { u = new URL(raw) } catch { return }
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return
    u.hash = ''
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_.*|fbclid|gclid)$/i.test(key)) u.searchParams.delete(key)
      else if (!(u.hostname === 'www.youtube.com' && key === 'v')) return
    }
    const domain = u.hostname.replace(/^www\./,'')
    const item = assets.get(u.href) ?? {url:u.href,domain,usages:[],search:search[domain]}
    if (!item.usages.some(x=>x.scope===usage.scope && x.client===usage.client && x.type===usage.type))
      item.usages.push(usage)
    if (Date.parse(check.checkedAt) > (Date.parse(item.checkedAt)||0))
      Object.assign(item,{checkedAt:check.checkedAt,http:check.http,redirected:check.redirected})
    assets.set(u.href,item)
  }
  for (const link of links) for (const usage of link.usages) add(link.url,usage,link)
  const monitored=new Set(links.filter(x=>x.monitor).map(x=>x.domain))
  for (const site of pulse?.sites ?? []) {
    const domain=site.domain
    monitored.add(domain)
    add('https://'+domain+'/',{scope:'markett',client:domain,type:'Monitor'})
    if (site.lastPost?.url) {
      try {
        if (new URL(site.lastPost.url).hostname.replace(/^www\./,'')===domain)
          add(site.lastPost.url,{scope:'markett',client:domain,type:'Feed item'})
      } catch {}
    }
  }
  for (const [domain,s] of Object.entries(search)) {
    if (!monitored.has(domain) && (s.gsc?.canonicalCoveredByReadableProperty || s.bing?.verified))
      add('https://'+domain+'/',{scope:'markett',client:domain,type:'Search property'})
  }
  return [...assets.values()].map(x=>({...x,monitor:monitored.has(x.domain),
    shared:x.usages.some(u=>u.scope==='talc') && x.usages.some(u=>u.scope==='markett')}))
}

export function mount(snapshot) {
  const by=id=>document.getElementById(id)
  const box=by('destinations'), list=by('dest-list'), filter=by('dest-filter'), query=by('dest-query')
  let links=[], status='Loading public links…'
  function element(parent,tag,label,style='') {
    const node=document.createElement(tag)
    node.textContent=label
    node.className=style
    parent.append(node)
    return node
  }
  const date=t=>new Date(t).toLocaleString('en-CA',{timeZone:'America/Vancouver',dateStyle:'medium',timeStyle:'short'})+' PT'
  function render() {
    if(box.hidden)return
    const {pulse,search,observed,mode}=snapshot()
    const talc=mode==='talc'
    const items=registry(links,pulse,search).filter(x=>!talc||x.usages.some(u=>u.scope==='talc'))
    const rows=items.filter(x=>{
      const tags=x.usages.map(u=>u.type)
      const group=filter.value
      return (group==='all'||(group==='search'&&(x.search?.gsc?.canonicalCoveredByReadableProperty||x.search?.bing?.verified))||
        (group==='shared'&&x.shared)||(group==='channels'&&tags.some(k=>['Video','Social'].includes(k)))||
        (group==='review'&&(!x.http||x.http!==200||x.redirected))||tags.includes(group)) &&
        [x.url,...x.usages.map(u=>u.client)].join(' ').toLowerCase().includes(query.value.trim().toLowerCase())
    })
    by('dest-heading').textContent=talc?'TALC destinations':'All destinations'
    by('dest-count').textContent=rows.length+' of '+items.length+' URLs'
    by('dest-note').textContent=[status,pulse?'Site checks '+date(pulse.checkedAt):'Site checks pending',
      observed?'Search evidence '+date(observed)+(Date.now()-Date.parse(observed)>7200000?' (stale)':''):'Search evidence unavailable'].filter(Boolean).join(' · ')
    const stats=by('dest-stats')
    stats.replaceChildren()
    for (const [label,n] of [['Unique URLs',rows.length],['Monitored domains',new Set(rows.filter(x=>x.monitor).map(x=>x.domain)).size],
      ['GSC domains',new Set(rows.filter(x=>x.search?.gsc?.canonicalCoveredByReadableProperty).map(x=>x.domain)).size],
      ['Bing domains',new Set(rows.filter(x=>x.search?.bing?.verified).map(x=>x.domain)).size]]) {
      const tile=element(stats,'div','','tot')
      element(tile,'strong',n)
      element(tile,'span',label)
    }
    list.replaceChildren()
    if(!rows.length)element(list,'p',status||'No matching destinations.')
    for(const x of rows){
      const card=element(list,'article','','tot')
      const link=element(card,'a',[...new Set(x.usages.map(u=>u.client))].join(' · '))
      link.href=x.url
      link.target='_blank'
      link.rel='noopener noreferrer'
      element(card,'div',x.url,'meta')
      element(card,'div',[...new Set(x.usages.map(u=>u.type)),x.shared?'Shared with MarketT':'',x.monitor?'Domain monitored':''].filter(Boolean).join(' · '))
      element(card,'div',x.http?'HTTP '+x.http+(x.redirected?' after redirect':'')+' · '+date(x.checkedAt):'URL check unconfirmed','meta')
      const s=x.search
      const access=[s?.gsc?.canonicalCoveredByReadableProperty?'Google Search Console':null,s?.bing?.verified?'Bing':null].filter(Boolean)
      element(card,'div',access.length?'Domain access · '+access.join(' + '):'Search access unconfirmed','meta')
      if(x.usages.some(u=>['Video','Social'].includes(u.type)))
        element(card,'div','Posting requires channel authorization','dest-warn')
    }
  }
  query.oninput=filter.onchange=render
  document.addEventListener('dest-refresh',render)
  async function load(){
    try{
      const res=await fetch('/api/destinations',{cache:'no-cache'})
      if(!res.ok)throw Error()
      const {assets:data}=await res.json()
      if(!Array.isArray(data))throw Error()
      links=data
      status=''
    }catch{status='Public links unavailable. Retry loading.'}
    render()
  }
  by('dest-retry').onclick=load
  let started=false
  document.addEventListener('dest-refresh',()=>{
    if(!box.hidden&&!started){started=true;load()}
  })
  const route=()=>{const view=location.hash.slice(1)
    if(['talc','destinations','ops','growth','investor'].includes(view))
      document.querySelector('[data-mode="'+view+'"]').click()
  }
  window.addEventListener('hashchange',route)
  route()
  if(!box.hidden&&!started){started=true;load()}
}
