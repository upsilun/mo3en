import { addDays, asDate, atTime, dateKey, gregorian, weekStart } from './dates.js'
import { categoryColor, colorStyle, escaped as e, icon, repeatNames, typeIcon } from './ui.js'
import { reminderLabel, reminderOccurs, reminderRows } from './reminders.js'
import { activeTaskRows, taskColumn, taskCompleted, taskOnCalendar, taskRows } from './tasks.js'
import { categoriesFor, visibleInCategory } from './categories.js'

const weekdays = ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت']
const fullDate = key => gregorian(asDate(key), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
const shortDate = key => gregorian(asDate(key), { month: 'short', day: 'numeric' })
const stampedDate = (key, today) => key === today ? 'اليوم' : key === addDays(today, 1) ? 'غدًا' : shortDate(key)

function countLabel(value) {
  return value === 1 ? 'عنصر واحد' : value === 2 ? 'عنصران' : `${value} ${value < 11 ? 'عناصر' : 'عنصرًا'}`
}

function completionButton(item, done = false) {
  const label = done ? 'إعادة فتح' : 'إنهاء المهمة'
  return `<button type="button" class="button task-finish" data-action="complete" data-id="${e(item.id)}" aria-label="${label} «${e(item.title)}»">${icon(done ? 'list-todo' : 'check')} ${label}</button>`
}

function ongoingTasksMarkup(records, categories, today) {
  const active = activeTaskRows(records, today)
  if (!active.length) return ''
  return `<section class="ongoing-tasks" aria-labelledby="ongoing-tasks-title">
    <h2 id="ongoing-tasks-title">${icon('list-todo')} مهام جارية</h2>
    ${active.map(({ item, deadline }) => {
      const category = categories.find(record => record.id === item.category)
      const end = deadline && deadline > today ? `حتى ${shortDate(deadline)}` : ''
      return `<article class="ongoing-task${category ? ' category-outline' : ''}" ${category ? colorStyle(category) : ''}>
      <div><h3>${e(item.title)}</h3>
        ${category || end ? `<p>${category ? `<span class="category-tag">${category.shared ? icon('users') : ''}${e(category.title)}</span>` : ''}${end ? `<span>${end}</span>` : ''}</p>` : ''}
      </div>
      ${completionButton(item)}
    </article>`
    }).join('')}
  </section>`
}

function entry(row, state, now, today, dayBreak) {
  const { item, occurrence, status, emphasis, due } = row
  const category = state.categories.find(record => record.id === item.category)
  const timing = status === 'late' ? 'فات الموعد' : reminderLabel(occurrence, due, today, now, Boolean(item.time))
  const title = status === 'open' ? shortDate(occurrence) : stampedDate(occurrence, today)
  return `<article class="entry${dayBreak ? ' day-break' : ''}${category && status === 'open' ? ' category-outline' : ''}" data-status="${status}"
    ${status === 'open' ? `data-due="${due}" data-day="${occurrence}" ${item.time ? 'data-timed' : ''}` : ''} ${category ? colorStyle(category) : ''}
    ${emphasis ? `data-emphasis="${emphasis}"` : ''}>
    <span class="item-icon">${icon(typeIcon(item.type))}</span>
    <div><h3 class="item-title">${e(item.title)}</h3>
      <div class="item-meta">${category ? `<span class="category-tag" ${colorStyle(category)}>${category.shared ? icon('users') : ''}${e(category.title)}</span>` : ''}
        <span>${e(item.type || 'تذكير')}</span>
        ${item.repeat && item.repeat !== 'once' ? `<span>${repeatNames[item.repeat]}</span>` : ''}
        ${item.time ? `<span>·</span><span>${e(state.formatTime(atTime(occurrence, item.time, state.timeZone)))}</span>` : ''}
      </div>
    </div>
    <div class="item-date">
      ${timing ? `<strong class="item-timing">${timing}</strong>` : ''}
      <span class="item-day">${title}</span>
    </div>
    <button class="icon-button item-menu" aria-label="تعديل ${e(item.title)}" title="تعديل" type="button" data-action="edit" data-id="${e(item.id)}">${icon('ellipsis')}</button>
  </article>`
}

function categoryFiltered(state) {
  return state.items.filter(item => visibleInCategory(state, item))
}

export function calendarRecords(state) {
  return categoryFiltered(state).filter(item => item.kind === 'tasks'
    ? state.taskVisibility?.done || !taskCompleted(item)
    : !state.calendarTasks)
}

function taskCard({ item, deadline, status }, categories, today) {
  const category = categories.find(record => record.id === item.category)
  const done = status === 'done'
  const period = !deadline ? `من ${stampedDate(item.start, today)}`
    : deadline === item.start ? stampedDate(deadline, today)
      : `${shortDate(item.start)} – ${shortDate(deadline)}`
  return `<article class="task-card" data-status="${status}" ${category ? colorStyle(category) : ''}>
    <div class="task-summary">
      <h3>${e(item.title)}</h3>
      <div class="item-meta">
        ${category ? `<span class="category-tag">${category.shared ? icon('users') : ''}${e(category.title)}</span>` : ''}
        <span>${period}</span>
        ${item.repeat && item.repeat !== 'once' ? `<span>${icon('bell')} ${repeatNames[item.repeat]}</span>` : ''}
        ${done ? '<span>مكتملة</span>' : status === 'late' ? '<span>فات موعدها</span>' : ''}
      </div>
    </div>
    <button type="button" class="icon-button item-menu" data-action="edit" data-id="${e(item.id)}" aria-label="تعديل ${e(item.title)}">${icon('ellipsis')}</button>
    ${completionButton(item, done)}
  </article>`
}

function taskPanel(rows, categories, today, columns, visibility) {
  const cards = entries => entries.map(row => taskCard(row, categories, today)).join('')
  if (!columns) return `<div class="task-list">${cards(rows)}</div>`
  const titles = { past: 'المنتهية والفائتة', today: 'اليوم', tomorrow: 'غدًا', upcoming: 'القادمة' }
  if (!visibility.done && !visibility.late) delete titles.past
  else if (!visibility.done || !visibility.late) titles.past = visibility.done ? 'المنتهية' : 'الفائتة'
  const groups = Object.groupBy(rows, row => taskColumn(row, today))
  return `<div class="task-columns">${Object.entries(titles).map(([key, label]) => {
    const entries = groups[key] || []
    return `<section class="task-column" data-column="${key}">
      <h3>${label} <span>${entries.length}</span></h3>${cards(entries)}
    </section>`
  }).join('')}</div>`
}

export function categoryChips(categories, selected, excluded = []) {
  return `<div class="chips category-filters" role="group" aria-label="تصفية حسب التصنيف">
    <button type="button" class="chip" data-action="filter" data-id="" aria-pressed="${!selected.length}">الكل</button>
    ${categories.map(category => `<button type="button" class="chip" data-action="filter" data-id="${e(category.id)}" ${colorStyle(category)} ${selected.includes(category.id) ? 'data-colored' : ''} aria-pressed="${selected.includes(category.id)}">${excluded.includes(category.id) ? icon('eye-off') : ''}${category.shared ? icon('users') : ''}${e(category.title)}</button>`).join('')}
    <button type="button" class="chip category-manage" data-action="categories" aria-label="إدارة التصنيفات" title="إدارة التصنيفات">${icon('tags')} التصنيفات</button>
  </div>`
}

export function panelMarkup(state, now) {
  const tasks = state.tab === 'tasks'
  const columns = tasks && state.taskView === 'columns'
  const categories = categoriesFor(state, state.tab)
  const section = { ...state, categories }
  const selectedCategories = state.categoryIds ?? []
  const records = categoryFiltered(state)
  const tabRecords = records.filter(item => item.kind === state.tab)
  const today = dateKey(now, state.timeZone)
  const reminders = tasks ? null : reminderRows(tabRecords, state, now)
  const visibility = { done: false, late: true, ...state.taskVisibility }
  const allTasks = tasks ? taskRows(tabRecords, state.selected, today, true) : []
  const rows = reminders?.upcoming ?? allTasks.filter(row => row.status === 'open' || visibility[row.status])
  const done = tasks ? rows.filter(row => row.status === 'done').length : 0
  const total = rows.length + (reminders?.past.length ?? 0)
  return `
    <div class="panel-heading">
      ${tasks ? `<div class="view-options" role="group" aria-label="عرض المهام">
        <button class="text-button" type="button" data-action="task-view" data-view="list" aria-pressed="${!columns}">${icon('list')} قائمة</button>
        <button class="text-button" type="button" data-action="task-view" data-view="columns" aria-pressed="${columns}">${icon('columns-4')} أعمدة</button>
      </div>` : `<button type="button" class="text-button" data-action="smart" aria-pressed="${state.preferences.smart}" title="تقديم النوع الأهم عند تساوي الموعدين">${icon('sparkles')} ترجيح الأهمية</button>`}
      <button type="button" data-action="add" class="button primary create-action">${icon('plus')}${tasks ? 'مهمة جديدة' : 'تذكير جديد'}</button>
    </div>
    <div class="filters">
      ${categoryChips(categories, selectedCategories, state.excluded?.[state.tab])}
      ${!tasks ? '' :
        `<div class="task-visibility" role="group" aria-label="إظهار المهام">
          ${Object.entries({done:'المنتهية', late:'الفائتة'}).map(([key, label]) =>
            `<button class="text-button" type="button" data-action="task-visibility" data-status="${key}" aria-pressed="${visibility[key]}">${visibility[key] ? 'إخفاء' : 'عرض'} ${label} (${allTasks.filter(row => row.status === key).length})</button>`).join('')}
        </div>`}
    </div>
    ${reminders?.past.length ? `<div class="reminder-history">
      ${reminders.remaining ? `<button type="button" class="text-button history-more" data-action="older" aria-controls="reminder-history-list">عرض تذكيرات أقدم (${reminders.remaining})</button>` : ''}
      <div class="entries reminder-entries" id="reminder-history-list" role="group" aria-label="التذكيرات الفائتة">
        ${reminders.past.map((row, index) => entry({ ...row, emphasis: 'recent' }, section, now, today, index > 0 && reminders.past[index - 1].occurrence !== row.occurrence)).join('')}
      </div>
    </div>` : ''}
    ${!tasks && (!state.selected || state.selected === today) ? ongoingTasksMarkup(records, categoriesFor(state, 'tasks'), today) : ''}
    ${tasks ? taskPanel(rows, categories, today, columns, visibility) : `<div class="entries reminder-entries">
      ${rows.map((row, index) => entry(row, section, now, today, index > 0 && rows[index - 1].occurrence !== row.occurrence)).join('')}
    </div>`}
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
  const records = calendarRecords(state)
  return `<div class="calendar-heading"><div><h2>التقويم</h2><p class="muted">${month}</p></div>
    <div class="calendar-nav">
      <button type="button" class="icon-button calendar-expand" data-action="calendar-expand" aria-label="تكبير التقويم" title="تكبير التقويم">${icon('expand')}</button>
      <button type="button" class="icon-button" data-action="month" data-delta="-1" aria-label="الشهر السابق" title="الشهر السابق">${icon('chevron-right')}</button>
      <button type="button" class="icon-button" data-action="month" data-delta="1" aria-label="الشهر التالي" title="الشهر التالي">${icon('chevron-left')}</button>
    </div></div>
    <div class="calendar-grid" style="--weeks:${slots/7}" aria-label="${month}">
      ${weekdays.map(name => `<span class="weekday" aria-hidden="true">${name}</span>`).join('')}
      ${days.map(key => {
        const items = records.filter(item => item.kind === 'reminders' ? reminderOccurs(item, key) : taskOnCalendar(item, key))
        const markers = [...new Set(items.map(item => item.kind))].map(kind => {
          const item = items.find(entry=>entry.kind===kind)
          const category = state.categories.find(c=>c.id===item.category)
          return `<span style="color:${category ? categoryColor(category) : 'inherit'}">${icon(kind==='tasks'?'list-todo':'bell')}</span>`
        })
        const dayLabel = fullDate(key) + (items.length ? `، ${countLabel(items.length)}` : '')
        const dayStyle = calendarStyle(key, today, state.month)
        return `<button type="button" class="day ${dayStyle}"
          data-action="day" data-date="${key}" aria-pressed="${state.selected === key}" ${key === today ? 'aria-current="date"' : ''}
          aria-label="${dayLabel}" title="${dayLabel}">
          ${Number(key.slice(8))}${markers.length ? `<span class="day-markers" aria-hidden="true">${markers.join('')}</span>` : ''}
        </button>`
      }).join('')}
    </div>
    <div class="calendar-footer">
      <button class="text-button" type="button" data-action="calendar-mode" aria-pressed="${state.calendarTasks}">${icon(state.calendarTasks ? 'list-todo' : 'calendar-days')} ${state.calendarTasks ? 'تقويم المهام' : 'التقويم العام'}</button>
      <button class="text-button" type="button" data-action="today">اليوم</button>
    </div>`
}

export function calendarStyle(key, today, month) {
  if (key === today) return 'today'
  if (key.slice(0, 7) < today.slice(0, 7)) return 'old-month'
  if (key < today) return 'past-day'
  return key.startsWith(month) && key.slice(0, 7) === today.slice(0, 7) ? '' : 'other-month'
}
