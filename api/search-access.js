import {readGoogleMonitor,googleStatus} from '../lib/google-monitor.mjs';

export default {async fetch(request) {
  if(request.method!=='GET') return new Response('Method not allowed',{status:405});
  const monitor = await readGoogleMonitor();
  const status = googleStatus(monitor);
  return Response.json({...status, sites:status.checkedAt?monitor.snapshot.sites:[]},
    {headers:{'Cache-Control':'public, max-age=0, s-maxage=90','X-Content-Type-Options':'nosniff'}});
}};
