import { dateKey } from './dates.js'
import { taskCompleted, taskDeadline } from './tasks.js'
import { reminderRows } from './reminders.js'

export function linkChoices(items, timeZone, now) {
  const today = dateKey(now, timeZone)
  const active = [], previous = []
  for (const item of items) {
    if (item.kind === 'tasks') {
      const date = taskDeadline(item)
      const past = taskCompleted(item) || (date && date < today)
      const group = past ? previous : active
      group.push({ item, date })
    } else {
      const { upcoming, past } = reminderRows([item], { timeZone, pastLimit: 1, preferences: {} }, now)
      const group = upcoming.length ? active : previous
      group.push({ item, date: (upcoming[0] || past[0])?.occurrence || item.start })
    }
  }
  const byDate = (a,b) => (a.date || '9999').localeCompare(b.date || '9999')
  return { active: active.sort(byDate), previous: previous.sort(byDate).reverse() }
}
