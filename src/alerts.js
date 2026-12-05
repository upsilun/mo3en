import { addDays, atTime, dateKey, taskOccurrence } from './dates.js'
import { reminderOccurs } from './reminders.js'

export function pendingAlerts(items, now, timeZone, preferences) {
  const today = dateKey(now, timeZone)
  const tomorrow = addDays(today, 1)
  const morning = atTime(today, '09:00', timeZone)
  const output = []
  function add(item, day, kind) {
    output.push({ item, kind, id: `${item.id}:${day}:${kind}` })
  }
  for (const item of items) {
    const task = item.kind === 'tasks'
    const occurs = day => task
      ? taskOccurrence(item, day) === day && !item.completed?.[day]
      : reminderOccurs(item, day)
    if (now >= morning && occurs(tomorrow)) add(item, tomorrow, 'tomorrow')
    if (!occurs(today)) continue
    const due = item.time ? atTime(today, item.time, timeZone) : morning
    const dayAlert = Math.min(morning.getTime(), due.getTime())
    if (now >= dayAlert) add(item, today, 'today')
    if (!preferences.alerts || task || !item.time || due.getTime() === dayAlert) continue
    const minutes = (due - now) / 60_000
    if (minutes <= 0 && minutes > -15) add(item, today, 'due')
    else if (minutes > 0 && minutes <= preferences.lead) add(item, today, 'lead')
  }
  return output
}
