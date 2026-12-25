// Public one-year calendar, with one day on either side for local time zones.
export default {
  async fetch(request) {
    if (request.method !== 'GET') return new Response(null,{status:405})
    const year = Number(new URL(request.url,'http://localhost').searchParams.get('year'))
    if (!Number.isInteger(year) || year < 1938 || year > 2076) return new Response(null,{status:400})
    const params = new URLSearchParams({
      kind:'c', neo:'false', 'date-min':(year-1)+'-12-31', 'date-max':(year+1)+'-01-02', 'dist-max':'0.5'
    })
    try {
      const response = await fetch('https://ssd-api.jpl.nasa.gov/cad.api?'+params,{signal:AbortSignal.timeout(7000)})
      if (!response.ok) throw new Error()
      const {fields,data=[],count} = await response.json()
      if (count == null || !Array.isArray(data)) throw new Error()
      const rows=data.map(row=>({name:row[fields.indexOf('des')],jd:Number(row[fields.indexOf('jd')]),au:Number(row[fields.indexOf('dist')])}))
        .filter(row=> typeof row.name==='string' && row.name.length<80 && row.jd>2400000 && row.jd<2500000 && row.au>0 && row.au<=.5)
      return Response.json(rows,{headers:{'Cache-Control':'public, max-age=1800, s-maxage=43200'}})
    } catch { return Response.json([],{status:503}) }
  }
}
