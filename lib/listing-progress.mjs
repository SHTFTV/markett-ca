// The magazine publishes on eligibility. Only its closed calendar day can miss a quota.
export const listingSite = 'loveourlistings.com';
export const listingZone = 'America/Dawson_Creek';
export const listingSections = ['waterfront','mansions','penthouses','ranches','acreage','beach-properties'];
const perSection = 3;
const target = listingSections.length * perSection;
const format = new Intl.DateTimeFormat('sv-SE', {timeZone:listingZone});
export const listingDay = value => format.format(new Date(value));
export async function readListingProof(fetcher=fetch) {
  try {
    const res = await fetcher('https://www.loveourlistings.com/daily-publication-proof.json', {
      redirect:'error', cache:'no-store', signal:AbortSignal.timeout(6000)
    });
    if (res.status !== 200) return null;
    const text = await res.text();
    return text.length <= 160000 ? JSON.parse(text) : null;
  } catch { return null; }
}

function breakdown(counts) {
  if (!listingSections.every(s=>Number.isSafeInteger(counts?.[s]) && counts[s]>=0)) return null;
  const bySection = Object.fromEntries(listingSections.map(s=>[s,counts[s]]));
  const remaining = Object.fromEntries(listingSections.map(s=>[s,Math.max(0,perSection-counts[s])]));
  const shortfall = Object.values(remaining).reduce((a,b)=>a+b,0);
  return {bySection,remaining,shortfall,filled:target-shortfall};
}

export function listingProgress(proof, now) {
  const date = listingDay(now);
  // Dawson Creek uses UTC−07 throughout the year. The end of the day is exclusive.
  const start = Date.parse(date+'T00:00:00-07:00');
  const yesterday = listingDay(start-1);
  const dueAt = new Date(start+86400000).toISOString();
  const result = {date,timezone:listingZone,target,dueAt,status:'unknown',previous:null};
  if (proof?.site!==listingSite || proof.timezone!==listingZone ||
      proof.targetPerSection!==perSection || proof.dailyTargetMinimum!==target) return result;
  // A stale snapshot from yesterday cannot establish a closed day's final result.
  const prev = proof.date===date ? proof.previousDay : null;
  const prior = prev?.date===yesterday && breakdown(prev.bySection);
  if (prior && prior.shortfall===prev.shortfall && prev.targetMet===(prior.shortfall===0))
    result.previous={date:yesterday,filled:prior.filled,shortfall:prior.shortfall};
  if (proof.date!==date) return result;
  const counts = breakdown(proof.bySection);
  if (!counts || !Array.isArray(proof.articles) || proof.articles.length!==proof.distinctNewLiveVerifiedPosts ||
      proof.shortfall!==counts.shortfall || proof.targetMet!==(counts.shortfall===0)) return result;
  const seen = new Set(), properties = new Set();
  const actual = Object.fromEntries(listingSections.map(s=>[s,0]));
  for (const a of proof.articles) {
    const published=Date.parse(a?.publishedAt), verified=Date.parse(a?.verifiedAt);
    const key=typeof a?.url==='string' && /^https:\/\/(?:www\.)?loveourlistings\.com\/journal\/([a-z0-9-]+)\/?$/.exec(a.url)?.[1];
    if (!key || seen.has(key) || !listingSections.includes(a.collection) ||
      !(published>=start && published<=verified && verified<=now) ||
      (a.propertyId && properties.has(a.propertyId))) return result;
    seen.add(key);
    if (a.propertyId) properties.add(a.propertyId);
    actual[a.collection]++;
  }
  if (listingSections.some(s=>actual[s]!==counts.bySection[s])) return result;
  const open = listingSections.filter(s=>counts.remaining[s]);
  const details = open.map(s=>s.replace('-',' ')+' '+counts.remaining[s]).join(', ');
  return {...result,...counts,status:counts.shortfall?'in-progress':'published',
    summary:counts.filled+' / '+target+' verified today · '+(counts.shortfall?counts.shortfall+' open':'All sections full'),
    outstanding:details?'Still needed · '+details:''};
}

export function applyListingProgress(row,proof,now) {
  const progress=listingProgress(proof,now);
  row.listingProgress=progress;
  row.overdueMinutes=null;
  row.nextTarget=progress.summary || 'Awaiting verified section counts for '+progress.date;
  if (progress.bySection) row.sectionCounts=progress.bySection;
  const missed=progress.previous?.shortfall;
  if (missed) row.problems.push('Yesterday closed '+missed+' short of '+target+' · '+progress.previous.date);
  if (!row.up || row.light==='red') return;
  if (progress.status==='unknown') {row.light='grey';return;}
  row.overdueMinutes=0;
  row.light=missed?'yellow':progress.status==='published'?'green':'progress';
}
