import { addDays, atTime, clockParts, dateKey } from './dates.js'

export const cities = [
  { name: 'الرياض', latitude: 24.7136, longitude: 46.6753 },
  { name: 'أبها', latitude: 18.2164, longitude: 42.5053 },
  { name: 'جدة', latitude: 21.5433, longitude: 39.1728 },
  { name: 'مكة المكرمة', latitude: 21.3891, longitude: 39.8579 },
  { name: 'المدينة المنورة', latitude: 24.5247, longitude: 39.5692 },
  { name: 'الدمام', latitude: 26.4207, longitude: 50.0888 }
].map(city => ({ ...city, timeZone: 'Asia/Riyadh' }))
const prayers = [
  ['Fajr', 'الفجر', 10, 'sunrise'],
  ['Dhuhr', 'الظهر', 20, 'sun'],
  ['Asr', 'العصر', 20, 'sun'],
  ['Maghrib', 'المغرب', 10, 'sunset'],
  ['Isha', 'العشاء', 20, 'moon-star']
]
async function json(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

const prayersUrl = import.meta.env?.DEV ? '/_mo3en/prayers' : 'https://api.aladhan.com/v1/timings'
const weatherUrl = import.meta.env?.DEV ? '/_mo3en/weather' : 'https://api.open-meteo.com/v1/forecast'

export function prayerTimes(data, key) {
  const ramadan = Number(data.date.hijri.month.number) === 9
  const timeZone = data.meta.timezone
  const maghrib = atTime(key, data.timings.Maghrib, timeZone)
  return prayers.map(([source, name, delay, icon]) => {
    const adhan = source === 'Isha' && ramadan ? new Date(maghrib.getTime() + 120 * 60_000) : atTime(key, data.timings[source], timeZone)
    const sunrise = source === 'Fajr' && data.timings.Sunrise ? atTime(key, data.timings.Sunrise, timeZone) : null
    return { name, source, key, adhan, iqama: new Date(adhan.getTime() + delay * 60_000), sunrise, icon, ramadan, timeZone }
  }).filter(prayer => Number.isFinite(prayer.adhan.getTime()))
}

export function nextPrayer(now, times) {
  const prayer = times.find(row => row.iqama >= now)
  if (!prayer) return null
  return { prayer, event: prayer.adhan <= now ? 'iqama' : 'adhan' }
}

export function clockPhase(now, times, timeZone) {
  const phaseByPrayer = { Fajr: 'dawn', Dhuhr: 'noon', Asr: 'afternoon', Maghrib: 'dawn', Isha: 'night' }
  const latest = times.findLast(prayer => prayer.adhan <= now)
  if (latest && now - latest.adhan < 12 * 3_600_000) {
    return latest.source === 'Fajr' && latest.sunrise && latest.sunrise <= now ? 'morning' : phaseByPrayer[latest.source]
  }
  const { hour } = clockParts(now, timeZone)
  if (hour < 4 || hour >= 19) return 'night'
  if (hour < 6 || hour >= 17) return 'dawn'
  if (hour < 12) return 'morning'
  return hour < 15 ? 'noon' : 'afternoon'
}

export async function getPrayers(location, now = new Date()) {
  const today = dateKey(now, location.timeZone)
  const dates = [-1, 0, 1, 2].map(offset => addDays(today, offset))
  const params = new URLSearchParams({ latitude: location.latitude, longitude: location.longitude, method: '4', calendarMethod: 'UAQ', iso8601: 'true' })
  const results = await Promise.allSettled(dates.map(async key => {
    const endpoint = key.split('-').reverse().join('-')
    const { data } = await json(`${prayersUrl}/${endpoint}?${params}`)
    return prayerTimes(data, key)
  }))
  const times = results.flatMap(result => result.status === 'fulfilled' ? result.value : [])
  if (!times.some(prayer => prayer.iqama > now)) throw new Error('prayer unavailable')
  return times.sort((a, b) => a.adhan - b.adhan)
}

export async function currentCity({ latitude, longitude }) {
  const params = new URLSearchParams({ latitude, longitude, localityLanguage: 'ar' })
  const info = await json(`https://api-bdc.net/data/reverse-geocode-client?${params}`)
  return info.city || info.locality || info.principalSubdivision || 'موقعي'
}

export async function getWeather(location) {
  const params = new URLSearchParams({
    latitude: location.latitude, longitude: location.longitude,
    current: 'temperature_2m,weather_code,is_day,cloud_cover,precipitation', timezone: 'auto'
  })
  const { current } = await json(`${weatherUrl}?${params}`)
  if (!Number.isFinite(current?.temperature_2m)) throw new Error('weather unavailable')
  const code = current.weather_code
  const [description, icon] = code <= 1 ? ['صحو', current.is_day ? 'sun' : 'moon-star']
    : code <= 3 ? ['غائم', 'cloud-sun']
      : code <= 48 ? ['ضباب', 'cloud-fog']
        : code < 71 || [80, 81, 82].includes(code) ? ['أمطار', 'cloud-rain']
          : code >= 95 ? ['رعد', 'cloud-lightning'] : ['ثلوج', 'cloud-snow']
  return { temperature: Math.round(current.temperature_2m), description, icon, code,
    cover:current.cloud_cover ?? (code > 1 ? 70 : 0), precipitation:current.precipitation ?? 0 }
}
