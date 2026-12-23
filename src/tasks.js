import { addDays, isRepeating, monthEnd, repeatOccurs, weekStart } from './dates.js'

export function taskDeadline(task) {
  if (task.end) return task.end
  if (task.mode === 'week') return addDays(weekStart(task.start), 6)
  if (task.mode === 'month') return monthEnd(task.start)
  return task.repeatEnd || (isRepeating(task) ? '' : task.start)
}

export function taskCompleted(task) {
  const completed = task.completed ?? {}
  if (typeof completed.task === 'boolean') return completed.task
  return Object.values(completed).includes(true)
}

export function taskOnCalendar(task, day) {
  const deadline = taskDeadline(task)
  return day === task.start || Boolean(deadline && day > task.start && day <= deadline)
}

export function taskAlertOn(task, day) {
  if (taskCompleted(task)) return false
  const deadline = taskDeadline(task)
  if (day < task.start || (deadline && day > deadline)) return false
  return isRepeating(task) ? repeatOccurs(task, day) : day === deadline
}

export function taskRows(records, selected, today, includeDone = false) {
  const priority = { open: 0, late: 1, done: 2 }
  return records.flatMap(item => {
    const done = taskCompleted(item)
    if (selected ? !taskOnCalendar(item, selected) : done && !includeDone) return []
    const deadline = taskDeadline(item)
    const status = done ? 'done' : deadline && deadline < today ? 'late' : 'open'
    return [{ item, deadline, occurrence: deadline || item.start, status }]
  }).sort((a, b) => (
    priority[a.status] - priority[b.status] || (a.status === 'late'
      ? b.occurrence.localeCompare(a.occurrence) : a.occurrence.localeCompare(b.occurrence))
  ))
}

export function taskColumn(row, today) {
  if (row.status !== 'open') return 'past'
  if (row.item.start <= today) return 'today'
  if (row.item.start === addDays(today, 1)) return 'tomorrow'
  return 'upcoming'
}

export function activeTaskRows(items, today) {
  return taskRows(items.filter(item => item.kind === 'tasks' && item.start <= today), '', today)
    .filter(row => row.status === 'open')
}
