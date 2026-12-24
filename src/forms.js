import { addDays, asDate, dateKey, formatTime, fromHijri, gregorian, monthEnd, toHijri, weekStart } from './dates.js'
import { colorStyle, escaped as e, icon, repeatNames } from './ui.js'
import { categoriesFor, importableCategories } from './categories.js'

const option = (value, label, current) => `<option value="${e(value)}" ${value === current ? 'selected' : ''}>${e(label)}</option>`
const filterOptions = (options, current) => Object.entries(options).map(([value, label]) => option(value, label, current)).join('')
const reminderTypes = [
  'واجب', 'اختبار', 'اجتماع', 'شخصي', 'محاضرة', 'مراجعة', 'تسليم مشروع', 'ورشة', 'موعد', 'مقابلة',
  'متابعة', 'تجديد اشتراك', 'دفع فاتورة', 'موعد طبي', 'دواء', 'تمرين', 'سفر', 'حجز', 'تسوق', 'مناسبة',
  'عيد ميلاد', 'اتصال', 'رسالة', 'موعد عمل', 'اجتماع فريق', 'أخرى'
]
const repeatWeekdays = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const dateField = (name, label, value = '', required = false) => `<label>${label}<input type="date" lang="en-US" name="${name}" value="${e(value)}" ${required ? 'required' : ''}></label>`
export const checkField = (name, label, value) => `<label class="toggle"><input type="checkbox" name="${name}" ${value ? 'checked' : ''}> ${label}</label>`
export const errorField = '<p class="form-error" role="alert"></p>'
export const actionRow = (label, id) => `<div class="form-actions">
  ${id ? `<button type="button" class="button danger" data-action="confirm-delete" data-id="${e(id)}">${icon('trash-2')} حذف</button>` : ''}
  <button type="button" class="button" data-action="close">إلغاء</button><button type="submit" class="button primary">${label}</button>
</div>`

export function categoryField(state, kind, item) {
  const value = item?.category || (state.categoryIds.length === 1 ? state.categoryIds[0] : '')
  // Editing a private record never publishes it, and shared records stay in their list.
  const categories = categoriesFor(state, kind).filter(c => !item || (item.shared ? c.id === value : !c.shared))
  const available = kind === 'notes' || item?.shared ? [] : importableCategories(state, kind)
  return `<label>التصنيف<select name="category" ${item?.shared ? 'disabled' : ''}>
    ${item?.shared ? '' : option('', 'بدون تصنيف', value)}
    ${categories.map(category => option(category.id, category.title + (category.shared ? ' · مشترك' : ''), value)).join('')}
  </select></label>
  <p class="form-note share-hint" hidden>سيرى كل أعضاء التصنيف هذا العنصر ويمكنهم تعديله وحذفه.</p>
  ${available.length ? `<details class="category-import">
    <summary>استيراد من ${kind === 'tasks' ? 'التذكيرات' : 'المهام'} ${icon('chevron-down')}</summary>
    <div class="chips">${available.map(category => `<button type="button" class="chip" data-colored data-action="import-category" data-id="${e(category.id)}" ${colorStyle(category)}>${icon('plus')}${e(category.title)}</button>`).join('')}</div>
  </details>` : ''}`
}

function recurrenceFields(item, advanced, task = false) {
  return `<div class="form-row">
    <label>${task ? 'تكرار التنبيه' : 'التكرار'}<select name="repeat">${filterOptions(repeatNames, item?.repeat || 'once')}</select></label>
  </div>
  ${task ? '<p class="form-note">تتكرر التنبيهات إلى أن تنهي المهمة أو ينتهي نطاقها.</p>' : ''}
  ${advanced ? `<fieldset class="settings-group repeat-options" hidden>
    <legend>${task ? 'إعدادات تكرار التنبيه' : 'إعدادات التكرار'}</legend>
    <div class="form-row">
      ${dateField('repeatStart', 'بداية التكرار (اختياري)', item?.repeatStart || '')}
      ${dateField('repeatEnd', 'نهاية التكرار (اختياري)', item?.repeatEnd || '')}
    </div>
    <fieldset class="repeat-weekdays" hidden><legend>أيام الأسبوع</legend>
      ${repeatWeekdays.map((day, index) => checkField(`repeat-day-${index}`, day, item?.repeatDays?.includes(index))).join('')}
      <p class="form-note">إذا تركتها فارغة، يتكرر في يوم البداية كل أسبوع.</p>
    </fieldset>
    <label class="repeat-monthly" hidden>يوم الشهر الميلادي
      <input type="number" min="1" max="31" step="1" name="repeatDate" value="${e(item?.repeatDate || '')}" placeholder="يوم البداية">
      <span class="form-note">في الشهر الأقصر يُستخدم آخر يوم منه.</span>
    </label>
  </fieldset>` : ''}`
}

function reminderFields(item, start, advanced) {
  const hijri = item?.calendar === 'hijri'
  const type = item?.type || ''
  const types = type && !reminderTypes.includes(type) ? [...reminderTypes, type] : reminderTypes
  return `<div class="form-row">
    <label>نوع التقويم<select name="calendar">${filterOptions({ gregorian: 'ميلادي', hijri: 'هجري · أم القرى' }, hijri ? 'hijri' : 'gregorian')}</select></label>
    <div class="gregorian-field">${dateField('start', 'تاريخ التذكير', start)}</div>
    <label class="hijri-field" hidden>تاريخ التذكير بالهجري<input name="hijri" dir="ltr" placeholder="1448-06-24" value="${e(toHijri(start))}" inputmode="numeric"></label>
  </div>
  <p class="form-note date-equivalent" aria-live="polite"></p>
  <label class="reminder-type">نوع التذكير<select name="type">
    ${option('', 'بدون نوع', type)}
    ${types.map(value => option(value, value, type)).join('')}
  </select></label>
  <label>الوقت <input name="time" type="time" lang="en-US" value="${e(item?.time || '')}"></label>
  <div class="chips" data-time-suggestions></div>
  ${advanced ? recurrenceFields(item, true) : ''}`
}

function taskFields(item, start, advanced) {
  const mode = item?.mode || (item?.repeat === 'once' && item?.end && item.end !== item.start ? 'custom' : 'day')
  return `<label>الفترة<select name="mode">${filterOptions({ day: 'يوم محدد', week: 'أسبوع محدد', month: 'شهر محدد', custom: 'تواريخ مخصصة' }, mode)}</select></label>
  <div class="form-row">
    <div class="task-start">${dateField('start', 'اختر التاريخ', start, true)}</div>
    <label class="task-month" hidden>اختر الشهر<input type="month" lang="en-US" name="month" value="${e(start.slice(0, 7))}"></label>
    <div class="task-end" ${item?.end && item.repeat !== 'once' ? 'data-existing-range' : ''}>${dateField('end', 'نهاية نطاق المهمة', item?.end || '')}</div>
  </div>
  <p class="form-note task-window"></p>
  ${recurrenceFields(item, advanced, true)}`
}

export function itemFormMarkup(state, item, now) {
  const task = (item?.kind || state.tab) === 'tasks'
  const start = item?.start || state.selected || dateKey(now, state.timeZone)
  const advanced = state.recurrenceReady || (item?.repeat && !task) || item?.repeatDays?.length || item?.repeatStart || item?.repeatEnd || item?.repeatDate
  return `<form class="form" data-form="${task ? 'task' : 'reminder'}" data-id="${e(item?.id || '')}">
    <label>العنوان<input name="title" maxlength="120" required placeholder="${task ? 'ماذا تريد أن تنجز؟' : 'بماذا تريد أن تتذكّر؟'}" value="${e(item?.title || '')}"></label>
    ${task ? taskFields(item, start, advanced) : reminderFields(item, start, advanced)}
    ${categoryField(state, task ? 'tasks' : 'reminders', item)}
    ${item?.shared ? '' : `<button type="button" class="text-button" data-action="categories" data-return="${e(item?.id || 'new')}">${icon('tags')} إدارة التصنيفات</button>`}
    ${errorField}${actionRow('حفظ', item?.id)}
  </form>`
}

function preferredTimes(records, type, category) {
  const counts = new Map()
  for (const record of records) {
    if (record.kind !== 'reminders' || !record.time) continue
    const weight = 1 + (type && record.type === type ? 3 : 0) + (category && record.category === category ? 2 : 0)
    counts.set(record.time, (counts.get(record.time) || 0) + weight)
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([time]) => time)
}

function normalizeDigits(value) {
  return value.trim().replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16))
}

export function hijriInput(value) {
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(normalizeDigits(value))
  return match ? fromHijri(...match.slice(1).map(Number)) : null
}

export function enhanceItemForm(form, state) {
  const fields = form.elements
  const show = (selector, visible) => {
    const node = form.querySelector(selector)
    node.hidden = !visible
    node.querySelector('input').disabled = !visible
  }
  const repeatOptions = form.querySelector('.repeat-options')
  const repeatDays = form.querySelector('.repeat-weekdays')
  const showRepeat = () => {
    repeatOptions.hidden = repeatOptions.disabled = fields.repeat.value === 'once'
    repeatDays.hidden = repeatDays.disabled = fields.repeat.value !== 'weekly'
    show('.repeat-monthly', fields.repeat.value === 'monthly')
  }
  if (repeatOptions) {
    fields.repeat.addEventListener('change', showRepeat)
    showRepeat()
  }
  if (form.dataset.form === 'reminder') {
    const note = form.querySelector('.date-equivalent')
    const updateDate = () => {
      const hijri = fields.calendar.value === 'hijri'
      show('.hijri-field', hijri)
      show('.gregorian-field', !hijri)
      const converted = hijri ? hijriInput(fields.hijri.value) : fields.start.value
      note.textContent = converted ? (hijri ? gregorian(asDate(converted), { dateStyle: 'long' }) : `هجريًا ${toHijri(converted)}`) : ''
    }
    fields.calendar.addEventListener('change', updateDate)
    fields.hijri.addEventListener('input', () => {
      const converted = hijriInput(fields.hijri.value)
      if (converted) fields.start.value = converted
      updateDate()
    })
    fields.start.addEventListener('change', () => {
      if (fields.start.value) fields.hijri.value = toHijri(fields.start.value)
      updateDate()
    })
    const suggestions = form.querySelector('[data-time-suggestions]')
    const suggest = () => {
      const times = preferredTimes(state.items.filter(item => item.id !== form.dataset.id), fields.type.value, fields.category.value)
      suggestions.innerHTML = times.length ? `<span class="form-note">من تذكيراتك السابقة</span>${times.map(time =>
        `<button type="button" class="chip" data-action="suggest-time" data-time="${e(time)}">${formatTime(new Date(`2020-01-01T${time}:00`), state.preferences.hour24)}</button>`).join('')}` : ''
    }
    fields.type.addEventListener('change', suggest)
    fields.category.addEventListener('change', suggest)
    updateDate()
    suggest()
    return
  }
  const note = form.querySelector('.task-window')
  const updateTask = () => {
    const mode = fields.mode.value
    const single = fields.repeat.value === 'once'
    show('.task-start', mode !== 'month')
    show('.task-month', mode === 'month')
    const hasRange = form.querySelector('.task-end').hasAttribute('data-existing-range')
    show('.task-end', mode === 'custom' || (!single && (mode === 'day' || hasRange)))
    fields.month.required = mode === 'month'
    fields.end.required = mode === 'custom'
    const { start, end } = taskDates(fields)
    note.textContent = start && end && start !== end ? `من ${gregorian(asDate(start), { day: 'numeric', month: 'long' })} إلى ${gregorian(asDate(end), { day: 'numeric', month: 'long' })}` : ''
  }
  form.addEventListener('change', updateTask)
  updateTask()
}

function taskDates(fields) {
  const mode = fields.mode.value
  const repeat = fields.repeat.value
  let start = fields.start.value
  let end = fields.end.disabled ? '' : fields.end.value
  if (mode === 'week' && start) {
    const first = weekStart(start)
    if (repeat === 'once') start = first
    if (repeat === 'once' || !end) end = addDays(first, 6)
  }
  if (mode === 'month' && fields.month.value) {
    start = `${fields.month.value}-01`
    if (repeat === 'once' || !end) end = monthEnd(start)
  }
  if (mode === 'day' && repeat === 'once') end = start
  return { start, end }
}

function recurrenceValue(fields, old, start, end = '') {
  if (!fields.repeatStart) return {}
  const repeat = fields.repeat.value
  const repeatStart = repeat !== 'once' ? fields.repeatStart.value : ''
  const repeatEnd = repeat !== 'once' ? fields.repeatEnd.value : ''
  const repeatDays = repeat === 'weekly' ? repeatWeekdays.flatMap((_, index) => fields[`repeat-day-${index}`].checked ? [index] : []) : []
  const repeatDate = repeat === 'monthly' ? Number(fields.repeatDate.value) : 0
  if ((repeatStart && repeatStart < start) || (repeatEnd && repeatEnd < (repeatStart || start)) || (end && repeatStart > end)) {
    throw new Error('اختر بداية ونهاية تكرار متوافقتين مع تاريخ العنصر.')
  }
  if (repeatDate && (!Number.isInteger(repeatDate) || repeatDate < 1 || repeatDate > 31)) throw new Error('اختر يومًا من 1 إلى 31.')
  const advanced = { repeatStart, repeatEnd, repeatDays, repeatDate }
  return repeat !== 'once' || (old?.kind === 'reminders' && old.repeat) || (old && 'repeatDays' in old) ? { repeat, ...advanced } : {}
}

export function itemValue(form, old, today) {
  const fields = form.elements
  const title = fields.title.value.trim()
  if (!title) throw new Error('اكتب عنوانًا أولًا.')
  const shared = { title, category: fields.category.value }
  if (form.dataset.form === 'task') {
    const { start, end } = taskDates(fields)
    if (!start || (end && end < start)) throw new Error('اختر نطاقًا يبدأ قبل تاريخ الانتهاء.')
    const value = { ...shared, kind: 'tasks', start, end, repeat: fields.repeat.value, mode: fields.mode.value, ...recurrenceValue(fields, old, start, end) }
    if (!old) value.completed = {}
    return value
  }
  const calendar = fields.calendar.value
  const input = (calendar === 'hijri' ? fields.hijri.value : fields.start.value).trim()
  const start = input ? (calendar === 'hijri' ? hijriInput(input) : input) : today
  if (!start) throw new Error('أدخل تاريخًا هجريًا صالحًا بصيغة سنة-شهر-يوم.')
  return { ...shared, kind: 'reminders', start, calendar, time: fields.time.value, type: fields.type.value.trim(), ...recurrenceValue(fields, old, start) }
}

export function categoryFormMarkup(categories, privateOnly = false, excluded = []) {
  return `<form class="form" data-form="category">
    <label>اسم التصنيف<input name="title" maxlength="32" required placeholder="مثل الجامعة أو مشاريع"></label>
    ${privateOnly ? '' : `<label class="toggle"><input type="checkbox" name="shared"> ${icon('users')} تصنيف مشترك</label>
    <p class="form-note" data-shared-info hidden>يبدأ التصنيف فارغًا. ادعُ الأعضاء بعد الإنشاء من إدارة التصنيفات.</p>`}
    ${categories.length ? `<p class="form-note">الإخفاء يستثني التصنيف من «الكل» والتقويم فقط. تظل التنبيهات مفعّلة.</p><div class="category-list">${categories.map(category => `
      <div class="category-row"><span class="category-tag" ${colorStyle(category)}>${e(category.title)}</span>
        <button type="button" class="text-button" data-action="exclude" data-id="${e(category.id)}" aria-pressed="${excluded.includes(category.id)}">${excluded.includes(category.id) ? icon('eye-off') + ' إظهار' : icon('eye') + ' إخفاء'}</button>
        ${category.shared ? `<button class="text-button" type="button" data-action="members" data-id="${e(category.id)}">${icon('users')} الأعضاء</button>` :
          `<button class="icon-button danger" type="button" data-action="confirm-category" data-id="${e(category.id)}" title="حذف" aria-label="حذف ${e(category.title)}">${icon('trash-2')}</button>`}</div>`).join('')}</div>` : ''}
    ${errorField}${actionRow('إضافة تصنيف')}
  </form>`
}
