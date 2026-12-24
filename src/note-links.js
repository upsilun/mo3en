import { escaped as e, icon } from './ui.js'
import { asDate, atTime, dateKey, gregorian } from './dates.js'
import { taskCompleted, taskDeadline } from './tasks.js'
import { reminderRows, reminderLabel } from './reminders.js'
import { linkChoices } from './link-choices.js'

const dateText = key => key ? gregorian(asDate(key), { day: 'numeric', month: 'long', year: 'numeric' }) : ''
const isTask = item => item.kind === 'tasks'
const label = item => isTask(item) ? 'مهمة' : 'تذكير'

function summary(item, state, now) {
  if (isTask(item)) return taskCompleted(item) ? 'مكتملة' : dateText(taskDeadline(item)) || 'مستمرة'
  const { upcoming, past } = reminderRows([item], { ...state, selected: '', pastLimit: 1 }, now)
  const row = upcoming[0] ?? past[0]
  if (!row) return dateText(item.start)
  const day = row.occurrence
  const time = item.time ? state.formatTime(atTime(day, item.time, state.timeZone)) : ''
  const relative = row.status === 'late' ? 'فات الموعد' :
    reminderLabel(day, row.due, dateKey(now, state.timeZone), now, !!item.time)
  return [relative, dateText(day), time].filter(Boolean).join(' · ')
}

export function linkedItems(ids, items) {
  const byId = new Map(items.map(item => [item.id, item]))
  return Array.from(new Set(ids || []), id => byId.get(id)).filter(Boolean)
}

export function relatedMarkup(note, state) {
  const items = linkedItems(note.linkedIds, state.items)
  if (!items.length) return ''
  const tasks = items.filter(isTask)
  const count = tasks.filter(taskCompleted).length
  const now = new Date()
  return `<section class="note-related" aria-label="العناصر المرتبطة">
    ${tasks.length ? `<div class="note-progress"><span>المهام · ${count} من ${tasks.length}</span>
      <progress value="${count}" max="${tasks.length}"></progress><bdi>${Math.round(100 * count / tasks.length)}%</bdi></div>` : ''}
    ${items.map(item => {
      const done = isTask(item) && taskCompleted(item)
      const attrs = isTask(item) ? `button type="button" data-action="complete" data-id="${e(item.id)}" aria-pressed="${done}" aria-label="${done ? 'إعادة فتح' : 'إنهاء المهمة'} «${e(item.title)}»"` : 'div'
      return `<${attrs} class="note-related-row">${icon(isTask(item) ? done ? 'circle-check' : 'circle-dashed' : 'bell')}
        <span>${e(item.title)}</span><small>${e(summary(item, state, now))}</small></${isTask(item) ? 'button' : 'div'}>`
    }).join('')}
  </section>`
}

export const linkControls = `<div class="note-connections">
  <div class="note-attached"></div>
  <div class="note-link-actions">
    <button type="button" class="text-button" data-rel="toggle" aria-expanded="false">${icon('link')} ربط مهمة أو تذكير <bdi>@</bdi></button>
    <button type="button" class="text-button" data-rel="draft" hidden>${icon('plus')} مهمة من التحديد</button>
  </div>
  <div class="link-picker" hidden>
    <input type="search" placeholder="ابحث عن مهمة أو تذكير" aria-label="بحث في المهام والتذكيرات">
    <div class="link-results"></div>
  </div>
  <div class="link-draft" hidden>
    <label>عنوان المهمة<input data-title maxlength="120"></label>
    <label>يوم المهمة<input type="date"></label>
    <button type="button" data-rel="create" class="button">إضافة عند الحفظ</button>
    <button type="button" data-rel="cancel" class="text-button">إلغاء</button>
  </div>
  <small class="link-feedback" role="status"></small>
</div>`

export function bindLinks(form, state, note, editor) {
  const root = form.querySelector('.note-connections')
  const find = selector => root.querySelector(selector)
  const picker = find('.link-picker')
  const search = find('input[type=search]')
  const draft = find('.link-draft')
  const title = find('[data-title]')
  const date = find('input[type=date]')
  const feedback = find('.link-feedback')
  const selected = new Set(note?.linkedIds || [])
  const pending = new Map()
  const toggle = find('[data-rel=toggle]')
  const draftButton = find('[data-rel=draft]')
  let selection = ''
  let showPast = false
  function render() {
    if (state.itemsReady) {
      const available = new Set([...state.items.map(item => item.id), ...pending.keys()])
      for (const id of selected) if (!available.has(id)) selected.delete(id)
    }
    const linked = linkedItems(selected, [...state.items, ...pending.values()])
    find('.note-attached').innerHTML = linked.map(item => `<button type="button" class="chip" data-rel="remove" data-id="${e(item.id)}"
      aria-label="فك ارتباط ${e(item.title)}">${icon(isTask(item) ? 'list-todo' : 'bell')}<span>${e(item.title)}</span>${icon('x')}</button>`).join('')
    if (picker.hidden) return
    const query = search.value.trim().toLowerCase()
    const options = state.items.filter(item => !selected.has(item.id) && item.title.toLowerCase().includes(query))
    const { active, previous } = linkChoices(options, state.timeZone, new Date())
    const row = ({item, date}) => `<button type="button" data-rel="add" data-id="${e(item.id)}">
      ${icon(isTask(item) ? 'list-todo' : 'bell')}<span>${e(item.title)}</span><small>${label(item)} · ${dateText(date) || 'مستمرة'}</small></button>`
    find('.link-results').innerHTML = (active.map(row).join('') || '<small>لا توجد عناصر جارية أو قادمة مطابقة.</small>') +
      (previous.length ? `<button type="button" data-rel="past" aria-expanded="${showPast}">${showPast ? 'إخفاء' : 'عرض'} العناصر السابقة (${previous.length}) ${icon('chevron-down')}</button>` : '') +
      (showPast ? previous.map(row).join('') : '')
  }
  function showPicker(open) {
    picker.hidden = !open
    toggle.setAttribute('aria-expanded', open)
    if (open) {
      showPast = false
      search.value = ''
      render()
      search.focus()
    }
  }
  function add(id) {
    if (selected.size >= 50) {
      feedback.textContent = 'تقدر تربط حتى 50 عنصرًا بالملاحظة.'
      return false
    }
    selected.add(id)
    showPicker(false)
    render()
    toggle.focus()
    return true
  }
  function showDraft(open) {
    draft.hidden = !open
    title.disabled = date.disabled = !open
    if (open) {
      title.value = selection.slice(0, 120)
      date.value = dateKey(new Date(), state.timeZone)
      title.focus()
    }
  }
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-rel]')
    if (!button) return
    feedback.textContent = ''
    const { rel, id } = button.dataset
    if (rel === 'toggle') showPicker(picker.hidden)
    if (rel === 'past') {
      showPast = !showPast
      render()
      find('[data-rel=past]')?.focus({preventScroll:true})
    }
    if (rel === 'add') add(id)
    if (rel === 'remove') {
      selected.delete(id)
      pending.delete(id)
      render()
    }
    if (rel === 'cancel') showDraft(false)
    if (rel === 'draft') { showPicker(false); showDraft(true) }
    if (rel === 'create') {
      if (!title.value.trim() || !date.value || !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) {
        feedback.textContent = 'حدّد عنوان المهمة ويومها.'
        return
      }
      const id = crypto.randomUUID()
      pending.set(id, { id, title: title.value.trim(), start: date.value, end: date.value,
        kind: 'tasks', mode: 'day', repeat: 'once', completed: {}, category: '' })
      if (add(id)) showDraft(false)
      else pending.delete(id)
    }
  })
  search.addEventListener('input', render)
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && (!picker.hidden || !draft.hidden)) {
      event.preventDefault()
      showPicker(false)
      showDraft(false)
      toggle.focus()
    }
    if (event.key === 'Enter' && event.target.matches('input')) {
      event.preventDefault()
      if (event.target === search) find('[data-rel=add]')?.click()
      else find('[data-rel=create]').click()
    }
  })
  const paper = form.querySelector('.note-paper')
  const source = form.elements.markdown
  function updateSelection() {
    const text = source.hidden ? editor.selection() : source.value.slice(source.selectionStart, source.selectionEnd)
    selection = text.trim().replace(/\s+/g, ' ')
    draftButton.hidden = !selection
  }
  editor.onSelection(updateSelection)
  for (const event of ['select', 'keyup', 'pointerup']) source.addEventListener(event, updateSelection)
  draftButton.addEventListener('mousedown', event => event.preventDefault())
  paper.addEventListener('keydown', event => {
    if (root.hidden || event.key !== '@' || event.isComposing || !event.target.closest('.note-visual,.note-source')) return
    const before = source.hidden ? editor.beforeCursor() : source.value.slice(0, source.selectionStart)
    if (before && !/\s$/.test(before)) return
    event.preventDefault()
    showPicker(true)
  })
  showDraft(false)
  render()
  return {
    render,
    save() {
      if (!draft.hidden) throw new Error('اضغط «إضافة عند الحفظ» أو ألغِ مسودة المهمة أولًا.')
      return { ids: [...selected], tasks: [...pending.values()] }
    }
  }
}
