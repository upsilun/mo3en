import { addDays, atTime, daysBetween, durationUnit } from './dates.js'

const priorityHours = { 'اختبار': 20, 'واجب': 12, 'اجتماع': 6 }
export const reminderPageSize = 5

export function reminderRows(records, state, now) {
  const { selected, pastLimit = 1, timeZone, preferences } = state
  const rows = records.filter(item => !selected || item.start === selected).map(item => {
    const due = item.time
      ? atTime(item.start, item.time, timeZone).getTime()
      : atTime(addDays(item.start, 1), '00:00', timeZone).getTime() - 1
    return { item, due, occurrence: item.start, status: due < now ? 'late' : 'open' }
  })
  const missed = rows.filter(row => row.status === 'late').sort((a, b) => b.due - a.due)
  const upcoming = rows.filter(row => row.status === 'open').sort((a, b) =>
    a.due - b.due ||
    (preferences.smart ? (priorityHours[b.item.type] || 0) - (priorityHours[a.item.type] || 0) : 0) ||
    String(a.item.id).localeCompare(String(b.item.id)))
  const nextDay = upcoming[0]?.occurrence
  return {
    past: missed.slice(0, pastLimit).reverse(),
    remaining: Math.max(0, missed.length - pastLimit),
    upcoming: upcoming.map(row => row.occurrence === nextDay ? { ...row, emphasis: 'next' } : row)
  }
}

export function reminderLabel(occurrence, due, today, now) {
  const days = daysBetween(today, occurrence)
  if (days <= 0) return 'اليوم'
  if (days === 1) return 'غدًا'
  const label = durationUnit(days, 'يوم', 'يومان', 'أيام')
  const remainingHours = Math.floor((due - now) / 3_600_000)
  const hours = remainingHours - days * 24
  return hours > 0 && hours < 24 ? `${label} و${durationUnit(hours, 'ساعة', 'ساعتان', 'ساعات')}` : label
}
