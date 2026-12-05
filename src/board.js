import { activeTaskRows, addDays, adjacentOccurrence, asDate, atTime, dateKey, gregorian, taskOccurrence, weekStart } from './dates.js'
import { categoryColor, colorStyle, escaped as e, icon, repeatNames, typeIcon } from './ui.js'
import { reminderLabel, reminderOccurs, reminderRows } from './reminders.js'

const weekdays = ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت']
const fullDate = key => gregorian(asDate(key), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const shortDate = key => gregorian(asDate(key), { month: 'short', day: 'numeric' })
const stampedDate = (key, today) => key === today ? 'اليوم' : key === addDays(today, 1) ? 'غدًا' : shortDate(key)

function countLabel(value) {
  return value === 1 ? 'عنصر واحد' : value === 2 ? 'عنصران' : `${value} ${value < 11 ? 'عناصر' : 'عنصرًا'}`
}

function taskRows(records, selected, today) {
  return records.flatMap(item => {
    if (selected) {
      const occurrence = taskOccurrence(item, selected)
      return occurrence ? [{ item, occurrence }] : []
    }
    const active = taskOccurrence(item, today)
    const next = active || adjacentOccurrence(item, today, 1)
    const previous = adjacentOccurrence(item, today, -1)
    if (item.repeat === 'once' && active) return item.completed?.[active] ? [] : [{ item, occurrence: active }]
    return [...new Set([next, previous].filter(Boolean))]
      .filter(occurrence => !item.completed?.[occurrence])
      .map(occurrence => ({ item, occurrence }))
  }).map(row => ({
    ...row,
    status: row.item.completed?.[row.occurrence] ? 'done' : row.occurrence < today ? 'late' : 'open'
  })).sort((a, b) => {
    const priority = { open: 0, late: 1, done: 2 }
    return priority[a.status] - priority[b.status] || (a.status === 'late'
      ? b.occurrence.localeCompare(a.occurrence) : a.occurrence.localeCompare(b.occurrence))
  })
}

function completionButton(item, occurrence, done = false) {
  const label = done ? 'إعادة فتح' : 'إنهاء المهمة'
  return `<button type="button" class="button task-finish" data-action="complete" data-id="${e(item.id)}" data-occurrence="${occurrence}" aria-label="${label} «${e(item.title)}»">${icon(done ? 'list-todo' : 'check')} ${label}</button>`
}

function ongoingTasksMarkup(records, categories, today) {
  const active = activeTaskRows(records, today)
  if (!active.length) return ''
  return `<section class="ongoing-tasks" aria-labelledby="ongoing-tasks-title">
    <h2 id="ongoing-tasks-title">${icon('list-todo')} مهام جارية</h2>
    ${active.map(({ item, occurrence }) => {
      const category = categories.find(record => record.id === item.category)
      return `<article class="ongoing-task${category ? ' category-outline' : ''}" ${category ? colorStyle(category) : ''}>
      <div><h3>${e(item.title)}</h3>
        ${category || occurrence > today ? `<p>${category ? `<span class="category-tag">${e(category.title)}</span>` : ''}${occurrence > today ? `<span>حتى ${shortDate(occurrence)}</span>` : ''}</p>` : ''}
      </div>
      ${completionButton(item, occurrence)}
    </article>`
    }).join('')}
  </section>`
}

function entry(row, state, now, today, dayBreak) {
  const { item, occurrence, status, emphasis, due } = row
  const task = item.kind === 'tasks'
  const category = state.categories.find(record => record.id === item.category)
  let timing = ''
  if (!task && status !== 'late') {
    timing = reminderLabel(occurrence, due, today, now, Boolean(item.time))
  }
  if (!task && status === 'late') timing = 'فات الموعد'
  if (task && status === 'late') timing = 'فات موعدها'
  if (task && status === 'done') timing = 'مكتملة'
  const title = !task && status === 'open' ? shortDate(occurrence) : stampedDate(occurrence, today)
  return `<article class="entry${dayBreak ? ' day-break' : ''}${!task && category && status === 'open' ? ' category-outline' : ''}" data-status="${status}"
    ${!task && status === 'open' ? `data-due="${due}" data-day="${occurrence}" ${item.time ? 'data-timed' : ''}` : ''} ${!task && category ? colorStyle(category) : ''}
    ${emphasis ? `data-emphasis="${emphasis}"` : ''}>
    <span class="item-icon">${icon(task ? 'list-todo' : typeIcon(item.type))}</span>
    <div><h3 class="item-title">${e(item.title)}</h3>
      <div class="item-meta">${category ? `<span class="category-tag" ${colorStyle(category)}>${e(category.title)}</span>` : ''}
        <span>${task ? (status === 'late' ? 'بقيت من موعد سابق' : repeatNames[item.repeat]) : e(item.type || 'تذكير')}</span>
        ${!task && item.repeat && item.repeat !== 'once' ? `<span>${repeatNames[item.repeat]}</span>` : ''}
        ${!task && item.time ? `<span>·</span><span>${e(state.formatTime(atTime(occurrence, item.time, state.timeZone)))}</span>` : ''}
      </div>
    </div>
    <div class="item-date">
      ${timing ? `<strong class="item-timing">${timing}</strong>` : ''}
      <span class="item-day">${title}</span>
      ${task ? completionButton(item, occurrence, status === 'done') : ''}
    </div>
    <button class="icon-button item-menu" aria-label="تعديل ${e(item.title)}" title="تعديل" type="button" data-action="edit" data-id="${e(item.id)}">${icon('ellipsis')}</button>
  </article>`
}

function categoryFiltered(state) {
  const selected = state.categoryIds ?? []
  return selected.length ? state.items.filter(item => selected.includes(item.category)) : state.items
}

export function panelMarkup(state, now) {
  const tasks = state.tab === 'tasks'
  const selectedCategories = state.categoryIds ?? []
  const records = categoryFiltered(state)
  const tabRecords = records.filter(item => item.kind === state.tab)
  const today = dateKey(now, state.timeZone)
  const reminders = tasks ? null : reminderRows(tabRecords, state, now)
  const rows = reminders?.upcoming ?? taskRows(tabRecords, state.selected, today)
  const done = tasks ? rows.filter(row => row.status === 'done').length : 0
  const total = rows.length + (reminders?.past.length ?? 0)
  return `
    <div class="panel-heading">
      <button type="button" data-action="add" class="button primary">${icon('plus')}${tasks ? 'مهمة جديدة' : 'تذكير جديد'}</button>
    </div>
    <div class="filters">
      <div class="chips" role="group" aria-label="تصفية حسب التصنيف">
        <button type="button" class="chip" data-action="filter" data-id="" aria-pressed="${!selectedCategories.length}">الكل</button>
        ${state.categories.map(category => `<button type="button" class="chip" data-action="filter" data-id="${e(category.id)}" ${colorStyle(category)} ${selectedCategories.includes(category.id) ? 'data-colored' : ''} aria-pressed="${selectedCategories.includes(category.id)}">${e(category.title)}</button>`).join('')}
        <button type="button" class="chip" data-action="categories" aria-label="إدارة التصنيفات" title="إدارة التصنيفات">${icon('plus')}</button>
      </div>
      ${!tasks ? `<button type="button" class="text-button" data-action="smart" aria-pressed="${state.preferences.smart}" title="تقديم النوع الأهم عند تساوي الموعدين">${icon('sparkles')} ترجيح الأهمية</button>` : ''}
    </div>
    ${reminders?.past.length ? `<div class="reminder-history">
      ${reminders.remaining ? `<button type="button" class="text-button history-more" data-action="older" aria-controls="reminder-history-list">عرض تذكيرات أقدم (${reminders.remaining})</button>` : ''}
      <div class="entries reminder-entries" id="reminder-history-list" role="group" aria-label="التذكيرات الفائتة">
        ${reminders.past.map((row, index) => entry({ ...row, emphasis: 'recent' }, state, now, today, index > 0 && reminders.past[index - 1].occurrence !== row.occurrence)).join('')}
      </div>
    </div>` : ''}
    ${!tasks && (!state.selected || state.selected === today) ? ongoingTasksMarkup(records, state.categories, today) : ''}
    <div class="entries${tasks ? '' : ' reminder-entries'}">
      ${rows.map((row, index) => entry(row, state, now, today, !tasks && index > 0 && rows[index - 1].occurrence !== row.occurrence)).join('')}
    </div>
    <div class="agenda-footer">
      ${total ? `<span>${tasks && state.selected ? `أُنجز ${done} من ${total}` : countLabel(total)}</span>` : ''}
      ${state.selected ? '<button type="button" class="text-button" data-action="clear-date">إلغاء تصفية التاريخ</button>' : ''}
    </div>`
}

export function calendarMarkup(state, now) {
  const today = dateKey(now, state.timeZone)
  const first = `${state.month}-01`
  const gridStart = weekStart(first)
  const date = asDate(first)
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0)
  const slots = Math.ceil((date.getDay() + last.getDate()) / 7) * 7
  const month = gregorian(date, { month: 'long', year: 'numeric' })
  const days = Array.from({ length: slots }, (_, index) => addDays(gridStart, index))
  const records = categoryFiltered(state).filter(item => !state.calendarTasks || item.kind === 'tasks')
  return `<div class="calendar-heading"><div><h2>التقويم</h2><p class="muted">${month}</p></div>
    <div class="calendar-nav">
      <button type="button" class="icon-button" data-action="month" data-delta="-1" aria-label="الشهر السابق" title="الشهر السابق">${icon('chevron-right')}</button>
      <button type="button" class="icon-button" data-action="month" data-delta="1" aria-label="الشهر التالي" title="الشهر التالي">${icon('chevron-left')}</button>
    </div></div>
    <div class="calendar-grid" aria-label="${month}">
      ${weekdays.map(name => `<span class="weekday" aria-hidden="true">${name}</span>`).join('')}
      ${days.map(key => {
        const items = records.filter(item => item.kind === 'reminders' ? reminderOccurs(item, key) : taskOccurrence(item, key))
        const markers = [...new Set(items.map(item => categoryColor(state.categories.find(category => category.id === item.category))))].slice(0, 3)
        const dayLabel = fullDate(key) + (items.length ? `، ${countLabel(items.length)}` : '')
        const dayStyle = key === today ? 'today' : !key.startsWith(state.month) ? 'other-month' : key < today ? 'past-day' : ''
        return `<button type="button" class="day ${dayStyle}"
          data-action="day" data-date="${key}" aria-pressed="${state.selected === key}" ${key === today ? 'aria-current="date"' : ''}
          aria-label="${dayLabel}" title="${dayLabel}">
          ${Number(key.slice(8))}${markers.length ? `<span class="day-markers" aria-hidden="true">${markers.map(color => `<span class="day-marker" style="--category:${color}"></span>`).join('')}</span>` : ''}
        </button>`
      }).join('')}
    </div>
    <div class="calendar-footer">
      <button class="text-button" type="button" data-action="calendar-mode" aria-pressed="${state.calendarTasks}">${icon(state.calendarTasks ? 'list-todo' : 'calendar-days')} ${state.calendarTasks ? 'تقويم المهام' : 'التقويم العام'}</button>
      <button class="text-button" type="button" data-action="today">اليوم</button>
    </div>`
}
