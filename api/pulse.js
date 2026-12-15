import config from '../lib/pulse-sites.json' with { type: 'json' };
import { checkAll } from '../lib/pulse-check.mjs';
// Live post pulse: checks every watched site's real public output on each request (cached 60 s at the edge).
export default async function handler(req, res) {
  try {
    const report = await checkAll(config);
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=3600');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(JSON.stringify(report));
  } catch (error) {
    res.status(500).json({ error: 'pulse-check-failed', detail: String(error?.message ?? error) });
  }
}
