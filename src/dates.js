export const DAY = 86_400_000
const pad = value => String(value).padStart(2, '0')
const zonedParts = (date, timeZone) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
}).formatToParts(date).map(({ type, value }) => [type, value]))
export function dateKey(date, timeZone) {
  if (!timeZone) return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const { year, month, day } = zonedParts(date, timeZone)
  return `${year}-${month}-${day}`
}
export function clockParts(date, timeZone) {
  const { hour, minute } = zonedParts(date, timeZone)
  return { hour: Number(hour), minute: Number(minute) }
}
export const asDate = key => new Date(`${key}T12:00:00`)
export function atTime(key, time = '00:00', timeZone) {
  if (/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/.test(time)) return new Date(time)
  const match = /^(\d{2}:\d{2})/.exec(time)
  if (!match) return new Date(NaN)
  const civil = `${key}T${match[1]}:00`
  if (!timeZone) return new Date(civil)
  const expected = Date.parse(civil + 'Z')
  if (!Number.isFinite(expected)) return new Date(NaN)
  let instant = expected
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const p = zonedParts(instant, timeZone)
    const actual = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`)
    if (expected === actual) break
    instant += expected - actual
  }
  return new Date(instant)
}
export const addDays = (key, count) => {
  const date = asDate(key)
  date.setDate(date.getDate() + count)
  return dateKey(date)
}
const serial = key => Date.parse(`${key}T00:00:00Z`) / DAY
export const daysBetween = (start, end) => serial(end) - serial(start)
export const monthEnd = key => {
  const date = asDate(key)
  return dateKey(new Date(date.getFullYear(), date.getMonth() + 1, 0))
}
export const weekStart = key => addDays(key, -asDate(key).getDay())
export const arabicLocale = 'ar-SA-u-ca-gregory-nu-latn'
export const gregorian = (date, options) => new Intl.DateTimeFormat(arabicLocale, options).format(date)
export const hijriLabel = (date, timeZone) => new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { dateStyle: 'long', timeZone }).format(date)
const hijriFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' })
const hijriParts = date => Object.fromEntries(hijriFormatter.formatToParts(date)
  .filter(part => ['year', 'month', 'day'].includes(part.type)).map(part => [part.type, Number(part.value)]))
const numericHijri = ({ year, month, day }) => year * 10000 + month * 100 + day
export function fromHijri(year, month, day) {
  if (!Number.isInteger(year) || year < 1356 || year > 1499 || month < 1 || month > 12 || day < 1 || day > 30) return null
  const target = numericHijri({ year, month, day })
  const estimatedYear = Math.floor(622 + year * 0.970224)
  let low = Math.floor(Date.UTC(estimatedYear - 2, 0, 1) / DAY)
  let high = Math.floor(Date.UTC(estimatedYear + 2, 0, 1) / DAY)
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    const utc = new Date(middle * DAY)
    const date = new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(), 12)
    const actual = numericHijri(hijriParts(date))
    if (actual === target) return dateKey(date)
    if (actual < target) low = middle + 1
    else high = middle - 1
  }
  return null
}
export function toHijri(key) {
  const { year, month, day } = hijriParts(asDate(key))
  return `${year}-${pad(month)}-${pad(day)}`
}
export function formatTime(date, hour24, timeZone) {
  return new Intl.DateTimeFormat(arabicLocale, { timeZone, hour: 'numeric', minute: '2-digit', hourCycle: hour24 ? 'h23' : 'h12' }).format(date)
}
export function durationUnit(number, one, two, few) {
  if (number === 1) return one
  if (number === 2) return two
  return `${number} ${number >= 3 && number <= 10 ? few : one}`
}
export function countdown(milliseconds) {
  const minutes = Math.max(0, Math.ceil(milliseconds / 60_000))
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  if (days) return [durationUnit(days, 'يوم', 'يومان', 'أيام'), hours && durationUnit(hours, 'ساعة', 'ساعتان', 'ساعات')].filter(Boolean).join(' و')
  if (hours) return [durationUnit(hours, 'ساعة', 'ساعتان', 'ساعات'), minutes % 60 && `${minutes % 60} د`].filter(Boolean).join(' و')
  return minutes ? durationUnit(minutes, 'دقيقة', 'دقيقتان', 'دقائق') : 'الآن'
}
export function taskDue(task, key) {
  return isRepeating(task) ? repeatOccurs(task, key) : key >= task.start && (!task.end || key <= task.end)
}
export const isRepeating = item => ['daily', 'weekly', 'monthly'].includes(item.repeat)

function repeatWindow(item, through = '') {
  const start = item.repeatStart && item.repeatStart > item.start ? item.repeatStart : item.start
  const end = [item.end, item.repeatEnd, through].filter(Boolean).sort()[0]
  return { start, end }
}

function weeklyDays(item) {
  return item.repeatDays?.length ? item.repeatDays : [asDate(item.repeatStart || item.start).getDay()]
}

function monthlyDate(item, key) {
  const day = item.repeatDate || Number((item.repeatStart || item.start).slice(8))
  return key.slice(0, 8) + pad(Math.min(day, Number(monthEnd(key).slice(8))))
}

export function repeatOccurs(item, key) {
  const { start, end } = repeatWindow(item)
  if (key < start || (end && key > end)) return false
  if (item.repeat === 'weekly') return weeklyDays(item).includes(asDate(key).getDay())
  if (item.repeat === 'monthly') return key === monthlyDate(item, key)
  return true
}

export function repeatCount(item, through) {
  const { start, end } = repeatWindow(item, through)
  if (end < start) return 0
  const days = daysBetween(start, end) + 1
  if (item.repeat === 'weekly') {
    const firstWeekday = asDate(start).getDay()
    return weeklyDays(item).reduce((count, day) => {
      const offset = (day - firstWeekday + 7) % 7
      return count + Math.max(0, Math.ceil((days - offset) / 7))
    }, 0)
  }
  if (item.repeat === 'monthly') {
    const months = (Number(end.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(end.slice(5, 7)) - Number(start.slice(5, 7)) + 1
    return Math.max(0, months - Number(monthlyDate(item, start) < start) - Number(monthlyDate(item, end) > end))
  }
  return days
}
export function taskOccurrence(task, key) {
  if (!taskDue(task, key)) return null
  return task.repeat === 'once' ? task.end || task.start : key
}
export function activeTaskRows(items, today) {
  return items.filter(item => item.kind === 'tasks').flatMap(item => {
    const occurrence = taskOccurrence(item, today)
    return occurrence && !item.completed?.[occurrence] ? [{ item, occurrence }] : []
  }).sort((a, b) => a.occurrence.localeCompare(b.occurrence) || a.item.title.localeCompare(b.item.title, 'ar'))
}
export function adjacentOccurrence(task, day, direction) {
  if (!isRepeating(task)) {
    const due = task.end || task.start
    return (direction < 0 ? due < day : due >= day) ? due : null
  }
  const { start, end } = repeatWindow(task)
  let date = direction < 0 ? addDays(day, -1) : day
  if (direction < 0 && end && date > end) date = end
  if (direction > 0 && date < start) date = start
  for (let offset = 0; offset < 32; offset += 1) {
    if (date < start || (end && date > end)) return null
    if (repeatOccurs(task, date)) return date
    date = addDays(date, direction)
  }
  return null
}
