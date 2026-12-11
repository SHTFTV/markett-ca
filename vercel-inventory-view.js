const root=document.getElementById('vercel-inventory-status');let inventory,overview,query=new URLSearchParams(location.search).get('site')??new URLSearchParams(location.search).get('project')??'',state='all';
const add=(tag,text,parent=root)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;parent.append(n);return n;};
const when=v=>v?new Date(v).toLocaleString('en-US',{timeZone:'America/Los_Angeles'})+' Pacific':'unknown';
function render(){
 if(!root)return;root.replaceChildren();const coverage=overview?.projectCoverage;
 if(!coverage){add('p','Full project coverage is loading or unavailable; no missing projects inferred.');return;}
 const c=coverage.counts;add('h3',c.vercelProjects+' Vercel projects · '+c.retainedDomainInventory+' retained registry domains');
 add('p',c.workingProjects+' working assigned hosts · '+c.nonliveProjects+' nonlive · '+c.unknownProjects+' unknown/protected · '+c.unmappedProjects+' unmapped. '+c.operatingDomainRows+' operating-domain rows is a separate denominator.');
 add('p','Current project/domain check '+when(coverage.checkedAt)+'. One row per project ID, including projects without custom domains or publishers. Deployment is not publication.');
 add('p','Reconciled custom-domain/retained-registry union: '+c.reconciledDomainInventory+' domains. Exact project IDs are deduplicated separately.');
 const extra=overview.publicationQuotas?.sites?.filter(q=>q.plan&&!coverage.rows.some(p=>p.customDomains.includes(q.site)))??[];for(const q of extra)add('p','Additional owned publication plan outside this Vercel mapping: '+q.site+' · today '+(q.verifiedToday??'unknown')+' · '+q.status+'. '+q.reason);
 add('p','Provider snapshot '+(coverage.providerFreshness??'unknown')+' · unattended account refresh '+(coverage.accountRefresh?.status??'unknown')+'. This authenticated connector snapshot does not prove future automatic inventory refresh. Publication receipts use their existing separate collector.');
 const label=add('label','Find Vercel project, domain or ID '),input=add('input',null,label);input.type='search';input.value=query;input.style.cssText='padding:12px;font-size:16px;max-width:100%;box-sizing:border-box';input.addEventListener('input',()=>{query=input.value;filterRows();});
 const select=add('select',null);select.setAttribute('aria-label','Project availability filter');for(const [v,t] of [['all','All projects'],['working','Working hosts'],['nonlive','Nonlive'],['unknown','Unknown / protected'],['unmapped','Unmapped']]){const o=add('option',t,select);o.value=v;}select.value=state;select.onchange=()=>{state=select.value;filterRows();};
 const summary=add('p',''),table=add('div','');table.id='all-project-coverage-rows';
 for(const p of coverage.rows){
  const card=add('article','',table);card.dataset.search=[p.name,p.projectId,...p.productionDomains,...p.customDomains].join(' ').toLowerCase();card.dataset.state=p.status;card.style.cssText='border:1px solid #38515b;border-radius:12px;padding:16px;margin:12px 0;overflow-wrap:anywhere;min-width:0';
  add('h4',p.name+' · '+p.status,card);add('small',p.projectId,card);add('p','Assigned production hosts: '+(p.productionDomains.join(', ')||'none returned'),card);
  for(const host of p.productionDomains){const a=add('a',host+' ↗',card);a.href='https://'+host+'/';a.target='_blank';a.rel='noopener';a.style.display='block';}
  for(const c of p.checks)add('small',c.host+' · HTTP '+(c.httpStatus??'unknown / DNS or connection failed')+' · '+when(c.checkedAt),card);
  add('p',p.blocker,card);add('small',p.nextAction,card);add('p','Latest deployment '+(p.latestDeployment?.readyState??'unknown')+' · '+when(p.latestDeployment?.createdAt?new Date(p.latestDeployment.createdAt).toISOString():null)+'; this does not count as an article.',card);
  for(const q of p.quota){const e=add('p','Today '+q.date+' Pacific: '+(q.verifiedToday??'unknown')+' verified · '+(q.plan?.label??'target unknown')+' · '+q.status,card);if(['missed','credential-needed'].includes(q.status))e.style.color='#ff939b';add('small',q.reason+(q.blocker?' '+q.blocker:''),card);if(q.credentialAction)add('strong',q.credentialAction,card);if(q.completedAfterDeadline===true)add('small','Published after the configured slot time; exact scheduled execution attribution remains unverified.',card);if(q.expectedSlot.dueAt)add('small','Expected deadline '+when(q.expectedSlot.dueAt),card);for(const r of q.receipts){const a=add('a',r.title??r.url,card);a.href=r.url;a.target='_blank';a.rel='noopener';a.style.display='block';}}
  if(!p.quota.length)add('p','Publication quota unknown: no exact existing site plan or usable current receipt binding. No zero or green inferred.',card);
  if(p.unregisteredDomains.length)add('small','Production domains not in retained domain registry: '+p.unregisteredDomains.join(', ')+'. Project remains visible here.',card);
 }
 function filterRows(){let count=0;for(const row of table.children){const match=row.dataset.search.includes(query.trim().toLowerCase())&&(state==='all'||(state==='unknown'?row.dataset.state.startsWith('unknown'):row.dataset.state===state));row.hidden=!match;if(match)count++;}summary.textContent=count+' / '+coverage.rows.length+' Vercel projects shown.';}filterRows();
}
window.addEventListener('ops-overview',e=>{overview=e.detail;render();});

async function refreshInventory(){try{const r=await fetch('/api/vercel-inventory',{cache:'no-store'});if(!r.ok)throw Error();inventory=await r.json();window.dispatchEvent(new CustomEvent('vercel-provider-inventory',{detail:inventory}));}catch{window.dispatchEvent(new CustomEvent('vercel-provider-inventory',{detail:null}));}}
refreshInventory();setInterval(refreshInventory,60000);

async function refreshCoverage(){try{const r=await fetch('/api/project-coverage',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();if(!Array.isArray(d.projectCoverage?.rows))throw Error();overview={...(overview??{}),projectCoverage:d.projectCoverage,publicationQuotas:d.publicationQuotas};render();}catch{if(!overview?.projectCoverage){root.textContent='Full project inventory read failed; coverage is unknown. Retry the existing dashboard.';}}}
refreshCoverage();setInterval(refreshCoverage,60000);
