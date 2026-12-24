import { escaped as e, icon } from './ui.js'
import { dateKey, asDate, gregorian } from './dates.js'
import { errorField } from './forms.js'

export function goalProgress(goal) {
  const steps = goal.steps || []
  return steps.length ? Math.round(100 * steps.filter(s => s.done).length / steps.length) : goal.progress
}

export function groupedGoals(groups, goals) {
  const buckets = new Map(groups.map(g => [g.id, { ...g, entries: [] }]))
  const loose = { id: '', title: 'بدون مجموعة', entries: [] }
  for (const goal of goals) (buckets.get(goal.group) || loose).entries.push(goal)
  return [...buckets.values(), loose].map(group => {
    group.entries.sort((a,b) => Number(goalProgress(a) === 100) - Number(goalProgress(b) === 100)
      || (a.deadline || '9999').localeCompare(b.deadline || '9999') || b.updatedAt - a.updatedAt)
    return group
  })
}

function goalCard(goal, today) {
  const progress = goalProgress(goal)
  const done = progress === 100
  const overdue = !done && goal.deadline && goal.deadline < today
  const deadline = goal.deadline ? gregorian(asDate(goal.deadline), { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  const status = done ? 'اكتمل الهدف' : overdue ? 'انتهى الموعد' : goal.deadline === today ? 'ينتهي اليوم' : ''
  return `<article class="goal-card">
    <button class="goal-overview" type="button" data-action="edit-goal" data-id="${e(goal.id)}" aria-label="تعديل هدف ${e(goal.title)}">
      <span class="goal-ring" style="--progress:${progress}%"><bdi>${progress}%</bdi></span>
      <span class="goal-copy"><strong>${e(goal.title)}</strong>
        <small>${e([status, deadline].filter(Boolean).join(' · ') || 'بدون موعد نهائي')}</small></span>
      ${icon('pencil')}
    </button>
    ${goal.steps.length ? `<div class="goal-steps">${goal.steps.map((step,index) => `<button type="button" data-action="step" data-id="${e(goal.id)}" data-index="${index}" aria-pressed="${step.done}">
      ${icon(step.done ? 'circle-check' : 'circle-dashed')}<span>${e(step.title)}</span>
    </button>`).join('')}</div>` : ''}
  </article>`
}

export function goalsMarkup(state) {
  const today = dateKey(new Date(), state.timeZone)
  const groups = groupedGoals(state.goalGroups, state.goals)
  return `<div class="goals-actions"><button type="button" class="text-button" data-action="group-new">${icon('folder-plus')} مجموعة جديدة</button></div>
  ${groups.map(group => `<section class="goal-group">
    <div class="goal-group-head"><h3>${group.id ? icon('folder') : icon('target')} ${e(group.title)} <small>${group.entries.length}</small></h3>
      ${group.id ? `<button class="text-button" type="button" data-action="edit-group" data-id="${e(group.id)}" aria-label="تعديل المجموعة ${e(group.title)}">${icon('pencil')}</button>` : ''}
      <button class="text-button" type="button" data-action="goal-new" data-id="${e(group.id)}" aria-label="إضافة هدف إلى ${e(group.title)}">${icon('plus')} هدف</button>
    </div>
    <div class="goal-grid">${group.entries.map(goal => goalCard(goal, today)).join('')}</div>
  </section>`).join('')}`
}

function actions(id) {
  return `${errorField}<div class="form-actions">
    ${id ? `<button type="button" class="text-button danger" data-action="goal-remove">${icon('trash-2')} حذف</button>` : ''}
    <button type="button" class="button" data-action="close">إلغاء</button>
    <button type="submit" class="button primary">حفظ</button></div>`
}

export function groupForm(group) {
  return `<form class="form" data-form="goalGroups" data-id="${e(group?.id)}">
    <label>اسم المجموعة<input required name="title" maxlength="64" placeholder="أهداف 2026" value="${e(group?.title)}"></label>
    ${actions(group?.id)}</form>`
}

function stepFields(step = {}) {
  return `<div class="step-fields"><input aria-label="مرحلة مكتملة" type="checkbox" ${step.done ? 'checked' : ''}>
    <input type="text" maxlength="120" aria-label="اسم المرحلة" placeholder="اسم المرحلة" value="${e(step.title)}">
    <button type="button" class="text-button" data-drop aria-label="إزالة المرحلة">${icon('x')}</button></div>`
}

export function goalForm(state, goal, groupId = '') {
  const selected = goal?.group || groupId
  return `<form class="form" data-form="goals" data-id="${e(goal?.id)}" data-version="${goal?.updatedAt || ''}">
    <label>اسم الهدف<input required name="title" maxlength="120" placeholder="الحصول على شهادة احترافية" value="${e(goal?.title)}"></label>
    <div class="form-row"><label>المجموعة<select name="group"><option value="">بدون مجموعة</option>
      ${state.goalGroups.map(g => `<option value="${e(g.id)}" ${g.id === selected ? 'selected' : ''}>${e(g.title)}</option>`).join('')}
      <option value="+">+ مجموعة جديدة</option></select></label>
      <label>الموعد النهائي<input type="date" name="deadline" value="${e(goal?.deadline)}"></label></div>
    <label hidden>اسم المجموعة الجديدة<input name="newGroup" maxlength="64" placeholder="أهداف 2026"></label>
    <div class="goal-meter"><div><span>نسبة الإنجاز</span><bdi></bdi></div>
      <input aria-label="نسبة الإنجاز" name="progress" type="range" min="0" max="100" value="${goal?.progress || 0}">
      <small class="muted">تُحسب النسبة تلقائيًا من المراحل المكتملة.</small>
    </div>
    <div class="steps-editor">${goal?.steps.map(stepFields).join('') || ''}</div>
    <button type="button" class="text-button" data-more>${icon('plus')} إضافة مرحلة</button>
    ${actions(goal?.id)}
  </form>`
}

function readSteps(form) {
  return [...form.querySelectorAll('.step-fields')].map(row => ({
    title: row.querySelector('[type=text]').value.trim(), done: row.querySelector('[type=checkbox]').checked
  })).filter(step => step.title)
}

export function bindGoal(form) {
  const fields = form.elements
  const steps = form.querySelector('.steps-editor')
  const add = form.querySelector('[data-more]')
  function refresh() {
    const values = readSteps(form)
    fields.newGroup.parentElement.hidden = fields.group.value !== '+'
    fields.newGroup.required = fields.group.value === '+'
    fields.progress.hidden = !!values.length
    form.querySelector('.goal-meter small').hidden = !values.length
    form.querySelector('.goal-meter bdi').textContent = goalProgress({ steps: values, progress: fields.progress.value }) + '%'
    add.disabled = steps.childElementCount >= 40
  }
  form.addEventListener('input', refresh)
  add.onclick = () => {
    steps.insertAdjacentHTML('beforeend', stepFields())
    steps.lastElementChild.querySelector('[type=text]').focus()
    refresh()
  }
  steps.onclick = event => {
    event.target.closest('[data-drop]')?.closest('.step-fields').remove()
    refresh()
  }
  refresh()
}

export function goalValues(form, groups) {
  const fields = form.elements
  const title = fields.title.value.trim()
  if (!title) throw new Error('اكتب اسمًا أولًا.')
  const creating = fields.group.value === '+'
  const name = fields.newGroup.value.trim()
  if (creating && !name) throw new Error('اكتب اسم المجموعة.')
  const existing = groups.find(g => g.title === name)
  const group = creating ? existing?.id || crypto.randomUUID() : fields.group.value
  const goal = { title, deadline: fields.deadline.value, group, steps: readSteps(form), progress: Number(fields.progress.value) }
  goal.progress = goalProgress(goal)
  return { goal, newGroup: creating && !existing ? name : null }
}
