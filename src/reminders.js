import { addDays, atTime } from './dates.js'

const priorityHours = { 'اختبار': 20, 'واجب': 12, 'اجتماع': 6 }

export function reminderRows(records, state, now) {
  const { selected, archive, timeZone, preferences } = state
  const rows = records.filter(item => !selected || item.start === selected).map(item => {
    const due = item.time
      ? atTime(item.start, item.time, timeZone).getTime()
      : atTime(addDays(item.start, 1), '00:00', timeZone).getTime() - 1
    return { item, due, occurrence: item.start, status: due < now ? 'late' : 'open' }
  })
  const missed = rows.filter(row => row.status === 'late').sort((a, b) => b.due - a.due)
  if (archive && !selected) return missed
  const upcoming = rows.filter(row => row.status === 'open').sort((a, b) => a.due - b.due)
  const first = upcoming.shift()
  const score = row => row.due - (priorityHours[row.item.type] || 0) * 3_600_000
  if (preferences.smart) upcoming.sort((a, b) => score(a) - score(b) || a.due - b.due)
  return [
    ...(selected ? missed : missed.slice(0, 2).map(row => ({ ...row, emphasis: 'recent' }))),
    ...(first ? [{ ...first, emphasis: 'next' }] : []),
    ...upcoming
  ]
}
