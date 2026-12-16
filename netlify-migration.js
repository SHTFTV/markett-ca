const byId = id => document.getElementById('migration-'+id);
const make = (tag, parent, label) => {
  const node = document.createElement(tag);
  if (label) node.textContent = label;
  parent.append(node);
  return node;
};
const link = (parent, label, host) => {
  if (!/^[a-z0-9.-]+$/i.test(host)) return make('span',parent,label);
  const a = make('a',parent,label);
  a.href='https://'+host+'/';
  a.rel='noopener noreferrer';
  a.target='_blank';
};
const when = date => new Intl.DateTimeFormat('en-CA', {
  timeZone:'America/Vancouver', dateStyle:'medium', timeStyle:'short'
}).format(new Date(date));
async function showMigration() {
  const response = await fetch('/netlify-migration.json', {cache:'no-store'});
  if (!response.ok) throw Error('Missing migration snapshot');
  const data = await response.json();
  if (data.projects.length !== data.projectCount) throw Error('Incomplete inventory');
  const rows = data.projects;
  const pending = rows.filter(r=>r.group==='pending');
  const off = rows.filter(r=>r.disabledAt);
  const stats = [
    [rows.length,'Previous sites reviewed'],
    [pending.length,'Domains still on the previous host'],
    [pending.filter(r=>r.check?.status===200).length,'Current sites responding for those domains'],
    [off.length,'Previous copies disabled']
  ];
  for (const [n,label] of stats) {
    const card=make('div',byId('totals'));
    card.className='card';
    make('strong',card,String(n));
    make('span',card,label);
  }
  byId('dates').textContent='Account checked '+when(data.accountCheckedAt)+' Pacific. Checked apex and www for '+data.domainsChecked+' domains. '+rows.filter(r=>r.group==='vercel').length+' sites already use current DNS, '+rows.filter(r=>r.group==='other').length+' used other DNS and '+rows.filter(r=>r.group==='standalone').length+' had no listed custom domain. Updated '+when(data.checkedAt)+' Pacific.';
  const stage=byId('stage'), query=byId('query');
  const requested = new URLSearchParams(location.search).get('site');
  if (requested && rows.some(r=>r.domain===requested)) {
    stage.value='all';
    query.value=requested;
  }
  const labels={pending:'Previous · apex + www',vercel:'Current · apex + www',other:'Other DNS',standalone:'No custom domain listed'};
  function render() {
    const match=query.value.trim().toLowerCase();
    const shown=rows.filter(r=>(stage.value==='all'||stage.value===r.group||(stage.value==='off'&&r.disabledAt))&&[r.domain,r.name,r.project].join(' ').toLowerCase().includes(match));
    const body=byId('rows');
    body.replaceChildren();
    byId('count').textContent=shown.length+' of '+rows.length+' projects';
    for(const r of shown) {
      const tr=make('tr',body), title=make('td',tr);
      if(r.domain) link(title,r.name,r.domain);
      else title.textContent=r.name;
      const route=make('td',tr,labels[r.group]);
      route.className=r.group==='pending'?'ops-yellow':'';
      const target=make('td',tr);
      if(r.check?.status===200) link(target,(r.group==='pending'?'Copy':r.group==='standalone'?'Archive':'Live domain')+' · HTTP 200 ↗',r.check.host);
      else target.textContent=r.check?.status?'Recheck HTTP '+r.check.status:'Unverified';
      const state=make('td',tr,r.disabledAt?'Disabled':r.legacy||'Retained');
      if(r.disabledAt) {state.title=when(r.disabledAt)+' Pacific'; state.className='ops-green';}
      const action=make('td',tr,r.next);
      action.style.minWidth='260px';
      if(r.webDNS) {
        const details=make('details',action);
        make('summary',details,r.webDNS.manager+' DNS targets');
        for(const ip of r.webDNS.apexA) make('div',details,'@  A  '+ip);
        const cname=make('div',details,'www  CNAME  '+r.webDNS.wwwCname);
        cname.style.overflowWrap='anywhere';
        make('small',details,'Routing checked '+when(r.dnsCheckedAt)+' Pacific');
      }
    }
    if(!shown.length)make('td',make('tr',body),'No matching projects').colSpan=5;
  }
  byId('filter').hidden=false;
  stage.addEventListener('change',render);
  query.addEventListener('input',render);
  render();
}
showMigration().catch(()=>{byId('dates').textContent='The migration report could not load. No change in routing or retirement status is assumed.';});
