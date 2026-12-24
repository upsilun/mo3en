import { predictPasses } from './station.js'
self.onmessage = async ({ data: city }) => {
  try {
    const cloudUrl = new URL(import.meta.env.DEV ? '/_mo3en/weather' : 'https://api.open-meteo.com/v1/forecast', self.location.href)
    cloudUrl.search = new URLSearchParams({ latitude:city.latitude.toFixed(1), longitude:city.longitude.toFixed(1),
      hourly:'cloud_cover', timeformat:'unixtime', forecast_days:7 })
    const [feed, forecast] = await Promise.all([
      fetch('/api/orbit',{signal:AbortSignal.timeout(12000)}).then(r => r.json()),
      fetch(cloudUrl,{signal:AbortSignal.timeout(6500)}).then(r=>r.json()).catch(()=>null)
    ])
    const hourly = forecast?.hourly
    const clouds = Object.fromEntries(hourly?.time?.map((seconds,i) => [seconds,hourly.cloud_cover[i]]) || [])
    self.postMessage({ ...predictPasses(feed.lines, city, new Date(), clouds), source:feed.source })
  } catch { self.postMessage(null) }
}
