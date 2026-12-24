import { twoline2satrec, propagate, gstime, eciToEcf, ecfToLookAngles, sunPos, jday, shadowFraction,
  degreesToRadians, radiansToDegrees } from 'satellite.js'
import { DAY, dateKey } from './dates.js'

const compass = ['الشمال','الشمال الشرقي','الشرق','الجنوب الشرقي','الجنوب','الجنوب الغربي','الغرب','الشمال الغربي']
const direction = angle => compass[Math.round(radiansToDegrees(angle)/45) % 8]

// Short-range SGP4 predictions only. Darkness and sunlight must overlap
// during the pass, not merely occur at two different times in it.
export function predictPasses(lines, city, now, clouds = {}) {
  if (!lines?.[0]?.startsWith('1 25544') || !lines[1]?.startsWith('2 25544')) throw new Error('Missing ISS orbit')
  const satellite = twoline2satrec(...lines)
  const epoch = (satellite.jdsatepoch - 2440587.5) * DAY
  if (!Number.isFinite(epoch) || Math.abs(+now - epoch) > 3*DAY) throw new Error('Outdated orbit')
  const end = Math.min(+now + 5*DAY, epoch + 6*DAY)
  const observer = { latitude: degreesToRadians(city.latitude), longitude: degreesToRadians(city.longitude), height: 0 }
  const passes = []
  let samples = []
  function finish() {
    if (!samples.length) return
    const lit = samples.filter(s => s.lit && s.dark)
    const segment = lit.length ? lit : samples
    const peak = segment.reduce((best,x) => x.el > best.el ? x : best)
    const cover = clouds[Math.round(peak.ms/3600000)*3600]
    const quality = !lit.length ? 0 : cover >= 75 || peak.el < 20 ? 1 : peak.el < 40 || cover >= 40 || !Number.isFinite(cover) ? 2 : 3
    const reason = !lit.length ? (samples.some(s => s.dark) ? 'المحطة في ظل الأرض وقت العتمة.' : 'ضوء النهار يحجبها عن النظر.') :
      (Number.isFinite(cover) ? `الغطاء السحابي المتوقع ${cover}%.` : 'بيانات السحب غير متاحة.') +
      (peak.el < 20 ? ' تمر بالقرب من الأفق.' : '')
    passes.push({ key: dateKey(new Date(peak.ms), city.timeZone), quality, reason, elevation: Math.round(peak.el),
      start: segment[0].ms, end: segment.at(-1).ms, peak: peak.ms, from: segment[0].direction, to: segment.at(-1).direction })
    samples = []
  }
  for (let ms = +now; ms < end; ms += samples.length ? 5000 : 20000) {
    const date = new Date(ms)
    const position = propagate(satellite,date)?.position
    if (!position) throw new Error('Propagation failed')
    const gmst = gstime(date)
    const angles = ecfToLookAngles(observer, eciToEcf(position, gmst))
    const el = radiansToDegrees(angles.elevation)
    if (el < 10) { finish(); continue }
    const sun = sunPos(jday(date)).rsun
    const scale = 149597870.7
    const sunlight = eciToEcf({ x:sun.x*scale, y:sun.y*scale, z:sun.z*scale }, gmst)
    const sunElevation = radiansToDegrees(ecfToLookAngles(observer, sunlight).elevation)
    samples.push({ ms, el, direction: direction(angles.azimuth), dark: sunElevation <= -5, lit: shadowFraction(sun, position) < .5 })
  }
  finish()
  return { passes, end, epoch }
}
