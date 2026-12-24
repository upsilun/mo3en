import { Body, Equator, Horizon, Illumination, MoonPhase, NextMoonQuarter, Observer, SearchLunarEclipse,
  SearchLocalSolarEclipse, SearchMoonQuarter, Seasons } from 'astronomy-engine'
import { atTime, dateKey, DAY, toHijri } from './dates.js'

const lunarNames = ['محرّم','صفر','ربيع الأول','ربيع الآخر','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوّال','ذو القعدة','ذو الحجة']
const holidays = {
  '09-01': ['🌙','أول رمضان','بداية شهر الصيام.'],
  '10-01': ['🎉','عيد الفطر','أول أيام شوّال بعد شهر رمضان.'],
  '12-08': ['🕋','يوم التروية','تبدأ مناسك الحج في اليوم الثامن من ذي الحجة.'],
  '12-09': ['⛰️','يوم عرفة','التاسع من ذي الحجة، يوم الوقوف بعرفة.'],
  '12-10': ['🐑','عيد الأضحى','يوم النحر، ويليه ثلاثة أيام التشريق.'],
  '01-01': ['✨','بداية السنة الهجرية','أول أيام محرّم.']
}
export function hijriInfo(key) {
  const code = toHijri(key)
  const [year, month, day] = code.split('-').map(Number)
  const festival = holidays[code.slice(5)]
  return { year, month: lunarNames[month-1], day, festival }
}
const phases = ['المحاق','هلال متزايد','التربيع الأول','أحدب متزايد','البدر','أحدب متناقص','التربيع الأخير','هلال متناقص']
const icons = ['🌑','🌒','🌓','🌔','🌕','🌖','🌗','🌘']
export function moonInfo(date) {
  const angle = MoonPhase(date)
  const fraction = Illumination(Body.Moon, date).phase_fraction
  const index = Math.round(angle / 45) % 8
  return { angle, fraction, name: phases[index], emoji: icons[index], percent: +(100 * fraction).toFixed(1) }
}
const seasons = [
  ['🌷','الربيع','اعتدال الربيع. يتقارب طول الليل والنهار وتزداد ساعات الضوء.'],
  ['☀️','الصيف','الانقلاب الصيفي. يبدأ النهار بالتناقص تدريجيًا بعد أطول أيام السنة.'],
  ['🍂','الخريف','اعتدال الخريف. يتقارب طول الليل والنهار وتقل ساعات الضوء.'],
  ['❄️','الشتاء','الانقلاب الشتوي. يبدأ النهار بالازدياد تدريجيًا بعد أقصر أيام السنة.']
]
export function seasonAt(month, latitude) {
  return seasons[(Math.floor((month % 12) / 3) + (latitude < 0 ? 1 : 3)) % 4]
}
const quarterTips = [
  'يقترب القمر من اتجاه الشمس. فرصة مناسبة لرصد النجوم في الأماكن المظلمة.',
  'يضيء نصف قرص القمر تقريبًا. تظهر تفاصيل الحفر بوضوح قرب الحد بين الضوء والظل.',
  'يكتمل ضوء القرص تقريبًا. ابحث عنه قرب الأفق الشرقي عند الغروب.',
  'يضيء النصف الآخر من القرص. جرّب رصده في ساعات الصباح المبكرة.'
]
export function skyYear(year, city) {
  const events = []
  const { latitude, longitude, timeZone } = city
  const observer = new Observer(latitude, longitude, 0)
  const begin = new Date(Date.UTC(year, 0, 1) - DAY)
  const end = new Date(Date.UTC(year+1, 0, 1) + DAY)
  const add = (instant, emoji, title, description, type) => {
    const key = dateKey(instant, timeZone)
    if (key.startsWith(String(year) + '-')) events.push({ key, instant, emoji, title, description, type })
  }
  const times = Seasons(year)
  ;[times.mar_equinox,times.jun_solstice,times.sep_equinox,times.dec_solstice].forEach((time,i) => {
    const [emoji,name,text] = seasons[(i + (latitude < 0 ? 2 : 0)) % 4]
    add(time.date, emoji, 'بداية ' + name, text, 'season')
  })
  for (let q = SearchMoonQuarter(begin); q.time.date < end; q = NextMoonQuarter(q)) {
    add(q.time.date, icons[q.quarter*2], phases[q.quarter*2], quarterTips[q.quarter], 'phase')
  }
  const kind = { total: 'كلي', partial: 'جزئي', penumbral: 'شبه ظل', annular: 'حلقي' }
  for (let next = begin; next < end;) {
    const eclipse = SearchLunarEclipse(next)
    const peak = eclipse.peak.date
    if (peak >= end) break
    const { ra, dec } = Equator(Body.Moon, peak, observer, true, true)
    const altitude = Horizon(peak, observer, ra, dec, 'normal').altitude
    add(peak, '🌘', 'خسوف ' + kind[eclipse.kind], altitude > 0
      ? `القمر فوق أفق ${city.name} عند الذروة بارتفاع ${Math.round(altitude)}°. يعتمد الوضوح على صفاء السماء.`
      : `القمر تحت أفق ${city.name} عند الذروة. قد يختلف ذلك خلال بقية الخسوف.`, 'eclipse')
    next = new Date(+peak + 10 * DAY)
  }
  for (let next = begin; next < end;) {
    const eclipse = SearchLocalSolarEclipse(next, observer)
    const peak = eclipse.peak.time.date
    if (peak >= end) break
    add(peak, '🌒', 'كسوف ' + kind[eclipse.kind], `ذروة الكسوف في ${city.name}. لا تنظر مباشرة إلى الشمس. استخدم نظارات كسوف معتمدة وفق ISO 12312-2.`, 'eclipse')
    next = new Date(+peak + 10 * DAY)
  }
  return events
}

export function dayMoon(key, timeZone) {
  const instant = key === dateKey(new Date(), timeZone) ? new Date() : atTime(key, '20:00', timeZone)
  return moonInfo(instant)
}

export function stationEvents(data, city, formatTime) {
  const time = ms => formatTime(new Date(ms))
  const days = Object.groupBy(data.passes, pass => pass.key)
  const labels = ['غير مرئية','رؤية ضعيفة','رؤية محتملة','رؤية جيدة']
  return Object.entries(days).map(([key, passes]) => {
    const best = [...passes].sort((a,b) => b.quality-a.quality || b.elevation-a.elevation)[0]
    const description = passes.map(p =>
      `${time(p.start)} – ${time(p.end)} · ${labels[p.quality]}\nمن ${p.from} إلى ${p.to}، الارتفاع ${p.elevation}° عند ${time(p.peak)}. ${p.reason}`).join('\n\n')
    return { key, type:'station', emoji:'🛰️', title:'المحطة · ' + labels[best.quality], instant:new Date(best.start),
      description: `محطة الفضاء الدولية فوق ${city.name} · توقعات تقريبية للمرور فوق 10° من الأفق.\n\n${description}` }
  })
}
