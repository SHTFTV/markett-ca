const host = document.getElementById('search-access-health');
const add = (tag, text, parent=host)=>{
  const el=document.createElement(tag);
  el.textContent=text;
  parent.append(el);
  return el;
};
const time = v=>v?new Date(v).toLocaleString('en-US',{timeZone:'America/Los_Angeles'})+' Pacific':'No successful read yet';
let last, query='', expanded=false;
function render(s) {
  const key=JSON.stringify(s);
  if(last===key) return;
  const focused=host.contains(document.activeElement);
  host.replaceChildren();
  add('h2','Google Search Console');
  const messages={
    blocked:s.reason==='credentials-missing'?'Connect the Google account in the worker’s GitHub Actions secrets.':
      'Google access needs attention. Check the connection and account permissions.',
    unavailable:'The account checkpoint is unavailable.',
    stale:'The last account read is over 24 hours old.',
    waiting:'Waiting for the first scheduled Google check.',
    partial:'Property list refreshed. Some sitemap checks are incomplete.',
    ok:'Property and sitemap checks completed.'
  };
  const state=add('strong',messages[s.status] || messages.unavailable);
  state.style.color=s.status==='ok'?'#8fe3ae':'#ffcb83';
  if(s.attemptedAt) add('p','Last attempt · '+time(s.attemptedAt)+(s.reason?' · '+s.reason:''));
  if(s.temporary) add('p','A temporary access token is in use. Connect a renewable grant to keep monitoring.');
  add('p','Last successful Google inventory · '+time(s.checkedAt));
  const link=add('a','Open Google Search Console');
  link.href='https://search.google.com/search-console';
  link.target='_blank';link.rel='noopener';
  if(!s.counts){last=key;return;}
  const c=s.counts;
  if(!s.fresh) add('p','Historical results below. Current status is unknown.');
  add('h3',c.totalProperties+' properties · '+c.uniqueDomains+' web domains');
  add('p',c.readableProperties+' readable · '+(c.totalProperties-c.readableProperties)+' without read access');
  if (s.changes) {
    const d=s.changes;
    add('p','Since '+time(d.since)+' · net property change '+d.propertyDelta+
      ' · portfolio roots gaining access '+d.gained+' · losing access '+d.lost);
  }
  add('p',c.sitemapRead+' of '+c.sitemapEligible+' eligible sitemap reports read · '+c.sitemapFailures+' failed · '+c.sitemapDeferred+' deferred');
  add('p',c.processed+' with a processed sitemap · '+c.withSitemapErrors+' with errors · '+c.withWarnings+' with warnings · '+c.pending+' pending · '+c.noSitemap+' with none submitted');
  add('p',c.heldProperties+' on hold · '+c.platformProperties+' platform properties. '+c.aggregateOnly+' properties appear only in totals. Sitemap reports do not measure indexed pages.');
  const detail=add('details','');
  const summary=add('summary','Check a portfolio domain',detail);
  summary.style.cursor='pointer';
  detail.open=expanded;
  detail.ontoggle=()=>{expanded=detail.open;};
  const input=add('input','',detail);
  input.type='search';input.placeholder='Filter domains';input.setAttribute('aria-label','Filter Search Console domains');
  input.style.cssText='width:100%;padding:12px;font-size:16px;box-sizing:border-box;margin-top:12px';
  input.value=query;
  const list=add('div','',detail);
  function rows() {
    list.replaceChildren();
    const sites=s.sites.filter(r=>r.domain.includes(query.trim().toLowerCase()));
    add('p',sites.length+' portfolio domains',list);
    for(const r of sites) {
      add('strong',r.domain,list);
      if(!r.properties.length && !r.otherPrefixes) add('p','No match in this account',list);
      if(r.otherPrefixes) add('p',r.otherPrefixes+' narrower prefixes in account totals',list);
      for(const p of r.properties) {
        const line=add('p',p.property+' · '+(p.readable?'Readable':'Access needed'),list);
        line.style.overflowWrap='anywhere';
        if(p.error) add('span',' · Sitemap check '+p.error,line);
        if(p.sitemap) add('span',' · '+(p.error?'Prior report · ':'')+p.sitemap.status+' · '+time(p.sitemap.checkedAt),line);
      }
    }
  }
  input.oninput=()=>{query=input.value;rows();};
  rows();
  if(focused && expanded) input.focus();
  last=key;
}
async function refresh(){
  try {
    const r=await fetch('/api/search-access',{cache:'no-store'});
    if(!r.ok) throw Error();
    render(await r.json());
  } catch {render({status:'unavailable'});}
}
refresh();
setInterval(refresh,60000);
