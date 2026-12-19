const ls='https://lsfencingandmetalwork.com', rw='https://www.rambowalls.com'
const examples={
 mwc:{name:'MWC Ltd',credit:'M. Woodward Contracting',base:'https://mwc.ltd',jobs:[
 {title:'Glass-guard staircase',image:'/assets/project-photos/staircase-glass.jpg',alt:'Staircase under construction with protected treads and a glass guard',path:'/projects/glass-guard-staircase/',
 note:'Show the staircase while the treads are still protected. Point out the view through the glass from the side.',
 drafts:[
 'Planning a staircase renovation? Take a look at this glass guard from the side. You can see the run of the stairs through the panels, even with the treads still covered during construction. See more of the project in our gallery.',
 'The tread covers are still on, but you can already see how the glass opens up the view across this stairway. What would you choose for your space, glass or a wood railing?',
 'One useful view to capture during a staircase renovation is the approach from the adjoining room. In this MWC progress photo, the side view shows how the glass guard frames the stairs and what remains visible beyond it.',
 'A staircase before the covers come off. MWC Ltd shares a construction photo that shows the glass guard in place while the stair treads are still protected.']},
 {title:'Residential wall framing',image:'/assets/project-photos/residential-framing.jpg',alt:'Residential timber wall framing with openings under construction',path:'/projects/residential-wall-framing/',
 note:'Use the wall framing photo. Show how the openings help a homeowner picture the layout before the walls are closed in.',
 drafts:[
 'The first time you walk through a framed home, the floor plan starts to make sense at full scale. This MWC project shows the timber walls and openings before the finishes go on. Visit the project page for a closer look.',
 'A few lines on a drawing become a room you can walk through. Here’s a look at the wall framing stage of one of our residential projects.',
 'A wide framing photo gives a renovation team a useful reference for the next walkthrough. This view shows the wall runs and openings together, making it easier to discuss the layout with the homeowner.',
 'When a floor plan takes shape. MWC Ltd’s residential framing photo captures the outlines of the rooms while the timber walls and openings are still visible.']}
 ]},
 ls:{name:'LS Fencing & Metal Work',credit:'LS Fencing & Metal Work',base:ls,jobs:[
 {title:'Backyard gate · Abbotsford',image:'/project-photos/abbotsford-four-foot-5080.jpg',alt:'Black gate between hedges viewed across the lawn',path:'/projects/abbotsford-four-foot-black-chain-link',
 note:'Four-foot black chain link in Abbotsford. Show the gate from the lawn and explain why we ask about the width of a mower.',
 drafts:[
 'Planning a backyard fence in Abbotsford? This four-foot black chain-link gate sits between two hedges. Before choosing a gate width, measure your widest mower and the space you need to turn through the opening. See the project photos for a view from the lawn.',
 'What needs to fit through your gate? A mower, a wheelbarrow, maybe both. Here’s a four-foot black chain-link project in Abbotsford with the gate tucked between the hedges.',
 'A clear opening and a nominal gate size can be different measurements. On a residential fencing quote, ask for the usable width with the gate open. Our Abbotsford project shows why the approach between hedges matters.',
 'A garden gate between two hedges. See how LS Fencing & Metal Work used four-foot black chain link to enclose an Abbotsford yard while keeping the view through the mesh.']},
 {title:'Burke Mountain Secondary · Coquitlam',image:'/project-photos/burke-mountain-secondary-5091.jpg',alt:'Black chain link beside a paved school walkway opposite a rock cut',path:'/projects/burke-mountain-secondary-chain-link',
 note:'Burke Mountain Secondary in Coquitlam. Focus on the paved walkway and the change in grade. Keep the school project separate from the residential work.',
 drafts:[
 'This school fencing project at Burke Mountain Secondary in Coquitlam shows black chain link alongside a paved walkway. Look through the gallery to see where the fence follows the path and meets the concrete edge.',
 'A walkway, a rock cut and a change in elevation. Take a closer look at the black chain-link fence beside the path at Burke Mountain Secondary in Coquitlam.',
 'Comparing school fencing proposals? For each change in grade, ask bidders to identify the fence alignment, the edge condition and the scope included in their price. These Burke Mountain Secondary photos show the walkway and concrete edge in context.',
 'Following the grade at Burke Mountain Secondary. LS Fencing & Metal Work’s school fencing gallery documents the relationship between a paved path, its concrete edge and the chain-link fence in Coquitlam.']}
 ]},
 rambo:{name:'Rambo Wall & Ceiling Limited',credit:'Mason McKenzie / Rambo Wall & Ceiling Limited',base:rw,jobs:[
 {title:'The Hive · Langley',image:'/projects/hive-langley/curved-recess.jpg',alt:'Drywall recess with rounded upper corners at The Hive',path:'/blog/the-hive-langley-drywall-installation-finishing',
 note:'The Hive in Langley. These are progress photos. Show the rounded recess and the arch before the final finishes go on.',
 drafts:[
 'Inside The Hive in Langley, the drywall follows a broad wall recess with two rounded corners. Our progress photos show the curves during installation and finishing. Take a look at the full gallery, including the arched corridor.',
 'Look at the two upper corners. That curve is already taking shape before the final finishes go on. A progress photo from our drywall work at The Hive in Langley.',
 'Progress photos give a commercial project team a record of details that are easy to miss after painting. At The Hive in Langley, our team documented the arched corridor and the curved wall recess during drywall installation and finishing.',
 'Before the paint at The Hive. Eight progress photos from Rambo Wall & Ceiling Limited follow the drywall work through a Langley interior, from an arched corridor to the rounded corners of a wall recess.']},
 {title:'BMO Lougheed Mall · Burnaby',image:'/projects/mason-oct21/bmo-lougheed-wood-ceiling.jpg',alt:'Custom wood slat ceiling at BMO Lougheed Mall',path:'/project/bmo-lougheed-wood-ceiling',
 note:'BMO at Lougheed Mall in Burnaby. Show the custom wood slat ceiling and where the lines meet the edges of the room.',
 drafts:[
 'See our custom wood slat ceiling installation at BMO in Lougheed Mall, Burnaby. The wide view shows the direction of the slats across the room. Open the project gallery for a closer look at the edges.',
 'Follow the wood slats across the room. At BMO Lougheed Mall in Burnaby, the ceiling draws your eye all the way to the glazing.',
 'When reviewing a specialty ceiling installation, look at both the field and the perimeter. Our BMO Lougheed Mall project in Burnaby shows the direction of the wood slats and how the ceiling meets the surrounding fit-out.',
 'A ceiling in two views. Rambo Wall & Ceiling Limited documents a custom wood slat installation at BMO in Burnaby’s Lougheed Mall with a room view and a closer look at the detail.']}
 ]}
}
const $=id=>document.getElementById(id)
const requested=new URLSearchParams(location.search).get('client')
const key=Object.hasOwn(examples,requested)?requested:'ls'
const client=examples[key]
const owner={ls:client.name,mwc:'MWC',rambo:'Rambo Walls'}[key]
const hooks={
 mwc:['Which view would you keep through this glass guard?','Can you picture the rooms before the walls close in?'],
 ls:['Will your mower make the turn between these hedges?','Follow the change in grade beside this school walkway.'],
 rambo:['Look at the two rounded corners above this recess.','Follow the wood slats right to the edge of the room.']
}
let hubs=[]
try {
 const res=await fetch('/api/destinations?scope=talc',{signal:AbortSignal.timeout(5000)})
 if(!res.ok)throw Error()
 hubs=(await res.json()).assets.filter(x=>x.usages.some(u=>u.scope==='talc'&&u.type==='Hub pitch'&&u.client===owner))
} catch {}
if(!hubs.length){
 const notice=document.createElement('p')
 notice.textContent='No trade hubs loaded. Reload to check the destination list.'
 $('choices').before(notice)
}
const names=['Google Business Profile','Facebook Pages','LinkedIn','TALC Journal','TikTok','YouTube Shorts','Instagram Reels','X','Client website',...hubs.map(h=>h.domain)]
const formats=['Google update · Learn more','Facebook Page · Photo or video','LinkedIn · Company post or video','TALC.tv · Editorial pitch','TikTok · Video caption','YouTube Shorts · Title and description','Instagram Reels · Caption','X · Video post','Client website · Project page update',...hubs.map(h=>'Editorial pitch · '+h.url)]
const source=()=>client.base+job.path
const guidance=i=>i===8?'Proposed website destination · '+site.value+' · Project source below.':i>=9||i===3?'Editorial review required. Link back to the client project.':i>=4?'Caption preview only. Requires an approved clip and account.':'Preview only. Confirm account and media permissions.'
function projectDrafts(j){
 const hook=hooks[key][j], tag={mwc:'#Renovation',rambo:'#CommercialInteriors',ls:'#ChainLinkFencing'}[key]
 const detail=job.drafts[1], project=job.title
 return [...job.drafts,hook+' '+tag+' #BehindTheBuild',project+' | '+client.name+'\n\n'+detail,
  detail+'\n\n'+tag+' #ProjectDetails',hook+' '+project+' · '+client.name,
  project+'\n\n'+job.drafts[0],
  ...hubs.map(h=>( {
   'acustiq.ca':'Architectural ceiling detail','drywallers.io':'Finishing detail', 'tenantimprovementcontractors.com':'Commercial fit-out case study',
   'chainlinkfencing.ca':'Chain-link planning', 'steelfencing.ca':'Steel fencing detail',
   'framers.io':'Framing and interior layout','generalcontractors.ltd':'Project coordination'
  }[h.domain]||'Project spotlight')+' · '+project+'\n\n'+job.drafts[2])]
}
const buttons=[],checks=[],seen=new Set()
const isHub=i=>i===3||i>=9
const help=document.createElement('p')
help.textContent='Choose one client site and up to one hub, including TALC Journal. Selecting a different hub replaces the previous one. Social channels and Google Business Profile are separate.'
$('choices').before(help)
const site=document.createElement('select')
site.setAttribute('aria-label','Client website for this push')
for(const url of key==='ls'?[client.base,'https://lsfence.ca']:[client.base])site.add(new Option(new URL(url).hostname,url))
$('choices').before(site)
site.onchange=()=>{seen.delete(8);if(checks[8].checked)view(8);invalidate()}
let job,drafts,index,photo,voice
$('company').textContent=client.name
document.title=client.name+' · TALC preview'
client.jobs.forEach((j,i)=>$('job').add(new Option(j.title,i)))
function validate(){
 const picks=checks.flatMap((x,i)=>x.checked?[i]:[])
 if(picks.filter(isHub).length>1){$('selection').textContent='Choose only one hub.';$('agree').disabled=true;$('reviewPlan').disabled=true;return}
 const pending=picks.filter(i=>!seen.has(i)||!drafts[i].trim())
 $('selection').textContent=!picks.length?'Choose at least one channel.':pending.length?'Review the draft above for '+pending.map(i=>names[i]).join(', ')+'.':picks.length+' selected · Preview only'
 $('agree').disabled=!picks.length||pending.length>0
 $('reviewPlan').disabled=$('agree').disabled||!$('agree').checked
}
function invalidate(){ $('agree').checked=false;validate() }
function view(i){
 index=i;seen.add(i)
 buttons.forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)))
 $('format').textContent=formats[i]
 $('identity').textContent=client.name
 $('caption').value=drafts[i]
 $('copyStatus').textContent=''
 const link=document.createElement('a')
 link.href=source();link.target='_blank';link.rel='noopener';link.textContent=source();link.style.overflowWrap='anywhere'
 $('action').replaceChildren(guidance(i)+' ',link)
 if(i>=9){
  const hub=link.cloneNode()
  hub.href=hubs[i-9].url;hub.textContent=hubs[i-9].domain
  $('action').prepend('Pitch to ',hub,'. ')
 }
 validate()
}
names.forEach((name,i)=>{
 const b=document.createElement('button')
 b.textContent=name;b.onclick=()=>view(i);buttons.push(b);$('tabs').append(b)
 const l=document.createElement('label'),c=document.createElement('input')
 l.className='check';c.type='checkbox';checks.push(c);l.append(c,name);$('choices').append(l)
 c.onchange=()=>{if(c.checked){if(isHub(i))checks.forEach((x,n)=>{if(n!==i&&isHub(n))x.checked=false});view(i)}invalidate()}
})
function reset(){
 site.selectedIndex=0
 if(photo)URL.revokeObjectURL(photo)
 if(voice)URL.revokeObjectURL(voice)
 photo=voice=null
 $('photo').value=$('voice').value=$('feedback').value=$('fileStatus').textContent=''
 $('audio').pause();$('audio').removeAttribute('src');$('audio').hidden=true
 job=client.jobs[$('job').selectedIndex];drafts=projectDrafts($('job').selectedIndex)
 $('image').src=client.base+job.image;$('image').alt=job.alt
 $('credit').textContent=job.alt+' · '+client.credit
 $('source').href=client.base+job.path;$('sample').textContent=job.note
 checks.forEach((c,i)=>{c.checked=i===0;const hide=i>=9&&$('job').selectedIndex===0&&key==='mwc'&&hubs[i-9].domain==='framers.io'||i>=9&&$('job').selectedIndex===1&&key==='rambo'&&hubs[i-9].domain==='drywallers.io';buttons[i].style.display=c.parentElement.style.display=hide?'none':''});seen.clear();view(0);invalidate()
}
$('job').onchange=$('reset').onclick=reset
$('caption').oninput=()=>{drafts[index]=$('caption').value;$('copyStatus').textContent='';invalidate()}
$('feedback').oninput=invalidate
$('agree').onchange=validate
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(drafts[index]+'\n'+client.base+job.path);$('copyStatus').textContent='Copied with project link'}
 catch{$('caption').select();$('copyStatus').textContent='Select Copy on your device'}
}
$('photo').onchange=()=>{
 const file=$('photo').files[0];if(!file)return
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)){ $('fileStatus').textContent='Choose a JPEG, PNG or WebP photo.';return }
 if(photo)URL.revokeObjectURL(photo)
 photo=URL.createObjectURL(file);$('image').src=photo;$('image').alt='Local photo preview'
 $('credit').textContent='Your local preview · Confirm usage rights before sharing.'
 $('fileStatus').textContent='Local photo only. Check each caption and the original link.'
 seen.clear();seen.add(index);invalidate()
}
$('voice').onchange=()=>{
 const file=$('voice').files[0];if(!file)return
 if(voice)URL.revokeObjectURL(voice)
 voice=URL.createObjectURL(file);$('audio').src=voice;$('audio').hidden=false
 $('fileStatus').textContent='Local audio preview only.';invalidate()
}
$('reviewPlan').onclick=()=>{
 validate();if($('reviewPlan').disabled)return
 const lines=['TALC beta · Preview only · No authorization or publication',client.name,job.title,client.base+job.path,$('credit').textContent]
 if(checks[8].checked) lines.push('Client website · '+site.value)
 checks.forEach((c,i)=>{if(c.checked)lines.push('\n'+formats[i],drafts[i],guidance(i),source())})
 lines.push('\nFeedback',$('feedback').value.trim()||'None added','\nNext step: confirm the facts, media rights, account and destination before publishing. Local attachments are excluded.')
 $('summary').textContent=lines.join('\n')+'\n\n';$('plan').showModal()
}
$('save').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([$('summary').textContent],{type:'text/plain'}))
 a.download='talc-'+key+'-preview.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
$('back').onclick=()=>$('plan').close()
reset()
