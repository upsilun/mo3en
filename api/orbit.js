// Cache the public ISS elements at the edge. No observer coordinates reach this route.
const feeds = [
  'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE',
  'https://api.wheretheiss.at/v1/satellites/25544/tles?format=text'
]
export default {
  async fetch(request) {
    if (request.method !== 'GET') return new Response(null, {status:405})
    for (const url of feeds) {
      try {
        const response = await fetch(url, {signal: AbortSignal.timeout(5000)})
        if (!response.ok) continue
        const lines = (await response.text()).trim().split(/\r?\n/).slice(-2)
        if (!lines[0]?.startsWith('1 25544') || !lines[1]?.startsWith('2 25544')) continue
        const year = 2000 + Number(lines[0].slice(18,20))
        const epoch = Date.UTC(year,0,1) + (Number(lines[0].slice(20,32))-1)*86400000
        if (!Number.isFinite(epoch) || Math.abs(Date.now()-epoch)>72*3600000) continue
        return Response.json({ lines, source:new URL(url).hostname }, {headers:{
          'Cache-Control':'public, max-age=3600, s-maxage=7200, stale-while-revalidate=1800'
        }})
      } catch { /* try the independent source */ }
    }
    return Response.json({error:'unavailable'}, {status:503})
  }
}
