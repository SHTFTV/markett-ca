import config from '../lib/pulse-sites.json' with { type: 'json' };
import { checkAll } from '../lib/pulse-check.mjs';
// Live post pulse: checks every watched site's real public output on each request (cached 60 s at the edge).
export default async function handler(req, res) {
  if (req.query?.progress === '1') {
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Type','application/x-ndjson');
    const send = event => res.write(JSON.stringify(event)+'\n');
    try {
      send({done:0,total:config.sites.length});
      const report = await checkAll(config,{onProgress:(done,total)=>send({done,total})});
      send({report});
    } catch { send({error:'Sweep failed'}); }
    return res.end();
  }
  try {
    const report = await checkAll(config);
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=3600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(JSON.stringify(report));
  } catch (error) {
    res.status(500).json({ error: 'pulse-check-failed', detail: String(error?.message ?? error) });
  }
}
