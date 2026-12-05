import { addDays, adjacentOccurrence, atTime, dateKey, daysBetween, durationUnit, isRepeating, repeatCount, repeatOccurs } from './dates.js'

const priorityHours = { 'اختبار': 20, 'واجب': 12, 'اجتماع': 6 }
export const reminderPageSize = 5

export const reminderOccurs = (item, date) => isRepeating(item) ? repeatOccurs(item, date) : item.start === date

function dueAt(item, date, timeZone) {
  return item.time
    ? atTime(date, item.time, timeZone).getTime()
    : atTime(addDays(date, 1), '00:00', timeZone).getTime() - 1
}

export function reminderRows(records, state, now) {
  const { selected, pastLimit = 1, timeZone, preferences } = state
  const today = dateKey(new Date(now), timeZone)
  const rows = []
  let pastTotal = 0
  const add = (item, occurrence) => {
    const due = dueAt(item, occurrence, timeZone)
    rows.push({ item, due, occurrence, status: due < now ? 'late' : 'open' })
  }
  for (const item of records) {
    if (selected || !isRepeating(item)) {
      const occurrence = selected || item.start
      if (!reminderOccurs(item, occurrence)) continue
      add(item, occurrence)
      if (rows.at(-1).status === 'late') pastTotal++
      continue
    }
    const firstOpenDay = dueAt(item, today, timeZone) < now ? addDays(today, 1) : today
    const pastCount = repeatCount(item, addDays(firstOpenDay, -1))
    pastTotal += pastCount
    let cursor = firstOpenDay
    for (let index = 0; index < Math.min(pastCount, pastLimit); index++) {
      cursor = adjacentOccurrence(item, cursor, -1)
      if (!cursor) break
      add(item, cursor)
    }
    const next = adjacentOccurrence(item, firstOpenDay, 1)
    if (next) add(item, next)
  }
  const missed = rows.filter(row => row.status === 'late').sort((a, b) => b.due - a.due)
  const upcoming = rows.filter(row => row.status === 'open').sort((a, b) =>
    a.due - b.due ||
    (preferences.smart ? (priorityHours[b.item.type] || 0) - (priorityHours[a.item.type] || 0) : 0) ||
    String(a.item.id).localeCompare(String(b.item.id)))
  const nextDay = upcoming[0]?.occurrence
  return {
    past: missed.slice(0, pastLimit).reverse(),
    remaining: Math.max(0, pastTotal - pastLimit),
    upcoming: upcoming.map(row => row.occurrence === nextDay ? { ...row, emphasis: 'next' } : row)
  }
}

export function reminderLabel(occurrence, due, today, now, hasTime) {
  const days = daysBetween(today, occurrence)
  if (days <= 0) return 'اليوم'
  if (days === 1) return 'غدًا'
  const label = `باقي ${durationUnit(days - 1, 'يوم', 'يومان', 'أيام')}`
  const hours = hasTime ? Math.floor((due - now) / 3_600_000) % 24 : 0
  return hours > 0 ? `${label} و${durationUnit(hours, 'ساعة', 'ساعتان', 'ساعات')}` : label
}
