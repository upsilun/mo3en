import '@fontsource-variable/rubik'
import './style.css'
import './planner.css'
import './workspace.css'
import { goalForm, groupForm, bindGoal, goalValues, goalProgress } from './goals.js'
import { inboxMarkup, membersMarkup, membersList, kindNames, isSpace } from './sharing.js'
import { installSnow } from './winter.js'
import { paintWeather } from './weather.js'
import { installMenu } from './context-menu.js'
import './controls.css'
import { categoriesFor, importableCategories, otherKind, nextColor } from './categories.js'
import { notesPanel, noteForm, mountEditor, noteReader, readerTitle } from './notes.js'
import { bindLinks, relatedMarkup } from './note-links.js'
import dawnArt from './weather.webp'
import morningArt from './morning.webp'
import noonArt from './noon.webp'
import afternoonArt from './afternoon.webp'
import nightArt from './night-sky.webp'
import { paintClockMoon } from './moon.js'
import { expandedCalendar, refreshCalendar, dismissCalendar } from './almanac.js'
import './almanac.css'
import { asDate, clockParts, countdown, dateKey, formatTime, gregorian, hijriLabel } from './dates.js'
import { pendingAlerts } from './alerts.js'
import { taskCompleted } from './tasks.js'
import { reminderLabel, reminderPageSize } from './reminders.js'
import { requestSystemNotifications, sendSystemNotification } from './notifications.js'
import { calendarMarkup, panelMarkup } from './board.js'
import { actionRow, categoryFormMarkup, checkField, enhanceItemForm, errorField, itemFormMarkup, itemValue } from './forms.js'
import { preferences, readLocal, useEmulators } from './storage.js'
import { cloudStorageBackend } from './firebase.js'
import { cities, clockPhase, currentCity, getPrayers, getWeather, nextPrayer } from './sky.js'
import { categoryColor, escaped as e, hydrateIcons, icon } from './ui.js'

const $ = selector => document.querySelector(selector)
const dialog = $('#dialog')
const body = $('#dialog-body')
const stage = $('#panel-stage')
const desktop = window.mo3enDesktop
const snow = installSnow()
const nativeDisplay = Boolean(desktop?.setDisplayMode)
const displayModes = {
  windowed: nativeDisplay ? 'نافذة عادية' : 'عرض عادي',
  workarea: nativeDisplay ? 'تكبير مع شريط مهام ويندوز' : 'عرض واسع',
  fullscreen: 'ملء الشاشة بالكامل'
}
const displayMenu = $('#display-menu')
let wideWeb = readLocal('mo3en.wide', false) === true
let activeDisplay = 'windowed'
const cityStorageKey = 'mo3en.location'
let location = readLocal(cityStorageKey, cities[0])
let cityVersion = 0
const cityName = () => location.name === 'الرياض · الموقع الافتراضي' ? 'الرياض' : location.name
const knownZone = () => location.timeZone || cities.find(city => city.name === cityName())?.timeZone
const state = {
  items: [], categories: [], notes: [], user: null, tab: 'reminders', pastLimit: 1, selected: '', categoryIds: [], calendarTasks: false,
  taskView: readLocal('mo3en.taskView', 'list'),
  journal: 'notes', goals: [], goalGroups: [], incoming: [], outgoing: [],
  excluded: {}, taskVisibility: { late: true, ...readLocal('mo3en.taskVisibility', {}), done: false },
  timeZone: knownZone(), month: dateKey(new Date(), knownZone()).slice(0, 7), preferences: { ...preferences },
  formatTime: date => formatTime(date, state.preferences.hour24, state.timeZone)
}
const clockArt = { dawn: dawnArt, morning: morningArt, noon: noonArt, afternoon: afternoonArt, night: nightArt }
let currentDay = ''
let lastMinute = -1
let toastTimer
let categoryReturn = null
let noteEditor = null
let originalNote = null
let categoryFilters = {}
let dialogVersion = 0
let lastWeatherRefresh = 0
let showPrayerSchedule = false
let weather = null
let prayers = []
let skyError = false
let skyJob = 0
let deliveringAlerts = false
const clock = $('.clock-card')
const effects = { weather:true, moon:true, ...readLocal('mo3en.effects',{}) }

function toast(message) {
  const node = $('#toast')
  node.textContent = message
  if (node.showPopover && !node.matches(':popover-open')) node.showPopover()
  node.classList.add('visible')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    node.classList.remove('visible')
    if (node.hidePopover && node.matches(':popover-open')) node.hidePopover()
  }, 4700)
}

// Keep the target alive between pointerdown and click. Firestore can publish
// several independent snapshots during a single mouse or touch gesture.
let press, pendingPanel = false, pendingCalendar = false, lastPanel, lastCalendar
document.addEventListener('pointerdown', event => {
  if (event.isPrimary && event.button === 0 && event.target.closest('#panel-stage, #calendar')) {
    press = event.pointerId
  }
}, true)
function releasePress(event) {
  if (press == null || (event.pointerId != null && event.pointerId !== press)) return
  press = null
  setTimeout(() => {
    if (!state.user) return
    if (pendingPanel) renderPanel()
    if (pendingCalendar) renderCalendar()
  }, 0)
}
window.addEventListener('pointerup', releasePress, true)
window.addEventListener('pointercancel', releasePress, true)
window.addEventListener('blur', releasePress)
window.addEventListener('pointermove', event => {
  if (press != null && !event.buttons) releasePress(event)
}, true)
document.addEventListener('visibilitychange', () => { if (document.hidden) releasePress({}) })

function renderPanel(animate = false) {
  if (press != null && !animate) { pendingPanel = true; return }
  pendingPanel = false
  const markup = state.tab === 'notes' ? notesPanel(state) : panelMarkup(state, new Date())
  if (lastPanel === markup && stage.firstElementChild) return
  lastPanel = markup
  const next = document.createElement('div')
  next.className = 'agenda-panel'
  next.innerHTML = markup
  const active = stage.contains(document.activeElement) ? document.activeElement : null
  for (const selector of ['.panel-heading', '.filters', '.journal-tabs']) {
    const old = stage.querySelector(selector)
    const fresh = next.querySelector(selector)
    if (old && fresh?.isEqualNode(old)) fresh.replaceWith(old)
  }
  stage.replaceChildren(next)
  if (active?.isConnected) active.focus({ preventScroll:true })
  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    stage.getAnimations().forEach(a => a.cancel())
    stage.animate([{ opacity: .2, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
      { duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)' })
  }
}

function renderCalendar() {
  if (press != null) { pendingCalendar = true; return }
  pendingCalendar = false
  const markup = calendarMarkup(state, new Date())
  if (lastCalendar !== markup || !$('#calendar').firstElementChild) $('#calendar').innerHTML = markup
  lastCalendar = markup
}

function renderAccount() {
  const count = state.incoming.filter(i => i.status === 'pending').length
  $('#inbox').hidden = !state.user
  $('#inbox span').hidden = !count
  $('#inbox span').textContent = count
  $('#inbox').title = count ? `الوارد · ${count}` : 'الوارد'
  const label = state.user ? 'حسابي' : 'تسجيل الدخول'
  $('#account').title = state.user?.displayName || label
  $('#account span').textContent = label
  $('#account').setAttribute('aria-label', label)
  for (const selector of ['#workspace', '#calendar', '#board-title', '#theme', '#settings']) $(selector).hidden = !state.user
  updateDisplayVisibility()
  $('#signup').hidden = Boolean(state.user)
  $('.shell').classList.toggle('signed-out', !state.user)
}

function renderTheme() {
  const theme = state.user ? state.preferences.theme : readLocal('mo3en.theme', 'light')
  if (state.user) localStorage.setItem('mo3en.theme', JSON.stringify(theme))
  document.documentElement.dataset.theme = theme
  $('#theme').innerHTML = icon(theme === 'dark' ? 'sun' : 'moon')
  document.querySelector('[name="theme-color"]').content = theme === 'dark' ? '#151518' : '#f5f5f7'
}

function updateState(data) {
  if (state.user?.uid !== data.user?.uid) {
    press = lastPanel = lastCalendar = undefined
    pendingPanel = pendingCalendar = false
    dismissCalendar()
    state.excluded = data.user ? readLocal('mo3en.excluded.' + data.user.uid, {}) : {}
    state.taskVisibility.done = false
    if (state.user && dialog.open) dialog.close()
    categoryFilters = {}
    categoryReturn = null
    state.journal = 'notes'
    Object.assign(state, { selected: '', categoryIds: [], pastLimit: 1, month: dateKey(new Date(), state.timeZone).slice(0, 7) })
    lastMinute = -1
  }
  const notesChanged = state.notes !== data.notes
  Object.assign(state, data)
  if (dialog.open && data.user) {
    const members = body.querySelector('.members')
    if (members && !members.querySelector('form') && !state.categories.some(c => c.id === members.dataset.id)) dialog.close()
    const list = members?.querySelector('.member-list')
    if (list) list.innerHTML = membersList(state, members.dataset.id)
    if (body.querySelector('.inbox')) body.querySelector('.inbox').outerHTML = inboxMarkup(state)
    const edit = body.querySelector('form[data-id]')
    if (edit?.dataset.id.includes(':') && !state.categories.some(c => c.id === edit.dataset.id.split(':')[0])) dialog.close()
    refreshReader(notesChanged)
    noteEditor?.links.render()
  }
  const categories = categoriesFor(state, state.tab)
  state.categoryIds = state.categoryIds.filter(id => categories.some(category => category.id === id))
  renderAccount()
  renderTheme()
  if (!state.user) {
    stage.replaceChildren()
    $('#calendar').replaceChildren()
    return
  }
  renderPanel()
  renderCalendar()
  refreshCalendar()
  tick()
  void checkAlerts(new Date())
}

function changeTab(tab) {
  if (state.tab === tab) return
  categoryFilters[state.tab] = state.categoryIds
  state.tab = tab
  const categories = categoriesFor(state, tab)
  state.categoryIds = (categoryFilters[tab] || []).filter(id => categories.some(category => category.id === id))
  state.pastLimit = 1
  for (const button of document.querySelectorAll('[data-tab]')) {
    const selected = button.dataset.tab === tab
    button.setAttribute('aria-selected', selected)
    button.tabIndex = selected ? 0 : -1
  }
  stage.setAttribute('aria-labelledby', `tab-${tab}`)
  renderPanel(true)
  renderCalendar()
}

function updateClock(now) {
  const { hour, minute } = clockParts(now, state.timeZone)
  $('#clock-hours').textContent = String(state.preferences.hour24 ? hour : (hour % 12 || 12)).padStart(2, '0')
  $('#clock-minutes').textContent = String(minute).padStart(2, '0')
  $('#clock-period').textContent = state.preferences.hour24 ? '' : hour < 12 ? 'صباحًا' : 'مساءً'
  $('#clock-city').textContent = cityName()
  $('#clock-hijri').textContent = hijriLabel(now, state.timeZone)
  $('#clock-gregorian').textContent = gregorian(now, { day: 'numeric', month: 'long', year: 'numeric', timeZone: state.timeZone })
  const phase = clockPhase(now, prayers, state.timeZone)
  const timeButton = $('.clock-time')
  timeButton.title = state.preferences.hour24 ? 'التبديل إلى 12 ساعة' : 'التبديل إلى 24 ساعة'
  timeButton.setAttribute('aria-pressed',String(state.preferences.hour24))
  if (effects.moon) paintClockMoon(clock, phase, now, location)
  else clock.querySelector('.sky-moon').hidden = true
  paintWeather(clock,effects.weather ? weather : null,phase)
  snow.setCity(location)
  if (clock.dataset.phase !== phase) {
    clock.dataset.phase = phase
    clock.style.setProperty('--clock-art', `url("${clockArt[phase]}")`)
  }
}

function renderSky(now) {
  const next = nextPrayer(now, prayers)
  const formatted = (prayer, event) => formatTime(prayer[event], state.preferences.hour24, prayer.timeZone)
  $('#prayer-current').innerHTML = next
    ? `<i aria-hidden="true">${icon(next.prayer.icon)}</i><strong>${next.prayer.name}</strong>
       <span>${next.event === 'adhan' ? 'الأذان' : 'الإقامة'} ${formatted(next.prayer, next.event)}</span>
       <span class="prayer-timer">${next.prayer[next.event] > now ? `بعد ${countdown(next.prayer[next.event] - now)}` : 'الآن'}</span>`
    : `<span>${skyError ? 'تعذّر تحميل المواقيت' : 'جارٍ تحميل المواقيت…'}</span>`
  if (weather) $('#prayer-current').insertAdjacentHTML('beforeend',
    `<span class="weather" title="${weather.description} · Open-Meteo">${icon(weather.icon)} ${weather.temperature}°</span>`)

  if (!showPrayerSchedule) return
  const today = dateKey(now, state.timeZone)
  const rows = prayers.filter(prayer => prayer.key === today)
  $('#prayer-schedule').innerHTML = `<h2>مواقيت اليوم</h2>
    ${rows.length ? `<ul>${rows.map(prayer => `<li class="${prayer.iqama < now ? 'prayer-past' : ''}" ${prayer === next?.prayer ? 'aria-current="time"' : ''}>
      <span><i aria-hidden="true">${icon(prayer.icon)}</i> <strong>${prayer.name}</strong></span>
      <span>الأذان ${formatted(prayer, 'adhan')} <span aria-hidden="true">·</span> الإقامة ${formatted(prayer, 'iqama')}</span>
    </li>`).join('')}</ul>` : '<p>مواقيت اليوم غير متاحة حاليًا.</p>'}
    ${rows.some(prayer => prayer.ramadan) ? '<p>رمضان · العشاء بعد المغرب بساعتين</p>' : ''}`
}

async function refreshSky() {
  const job = ++skyJob
  lastWeatherRefresh = Date.now()
  const selectedLocation = location
  await Promise.allSettled([
    getWeather(selectedLocation).then(value => { if (job === skyJob) weather = value }),
    getPrayers(selectedLocation).then(value => {
      if (job === skyJob) {
        prayers = value
        skyError = false
        const zone = value[0]?.timeZone || knownZone()
        if (zone !== state.timeZone) {
          state.timeZone = zone
          renderPanel()
          refreshCalendar()
          lastMinute = -1
        }
        if (location.timeZone !== state.timeZone) {
          location = { ...location, timeZone: state.timeZone }
          localStorage.setItem(cityStorageKey, JSON.stringify(location))
          void desktop?.saveCity?.(location).catch(() => {})
        }
      }
    }).catch(() => { if (job === skyJob) skyError = true })
  ])
  if (job === skyJob && state.user) tick()
}

function updateReminderTimers(now, today) {
  if (!state.user || state.tab !== 'reminders' || press != null) return
  for (const entry of stage.querySelectorAll('[data-due]')) {
    const due = Number(entry.dataset.due)
    if (due < now) {
      const focused = stage.contains(document.activeElement) && document.activeElement.dataset.id
      renderPanel()
      if (focused) stage.querySelector(`[data-action="edit"][data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true })
      return
    }
    if (today) {
      const label = entry.querySelector('.item-timing')
      const value = reminderLabel(entry.dataset.day, due, today, now, entry.hasAttribute('data-timed'))
      if (label.textContent !== value) label.textContent = value
    }
  }
}

function tick() {
  if (!state.user) return
  const now = new Date()
  const today = dateKey(now, state.timeZone)
  updateClock(now)
  renderSky(now)
  if (currentDay !== today) {
    if (state.month === currentDay.slice(0, 7)) state.month = today.slice(0, 7)
    currentDay = today
    renderCalendar()
    refreshCalendar()
    renderPanel()
  }
  updateReminderTimers(now, today)
  if (Math.floor(now.getTime() / 60_000) !== lastMinute) {
    if (dialog.open) refreshReader()
    lastMinute = Math.floor(now.getTime() / 60_000)
    void checkAlerts(now)
  }
  if (now.getTime() - lastWeatherRefresh > 15 * 60_000) refreshSky()
}

async function checkAlerts(now) {
  if (!state.user || deliveringAlerts) return
  deliveringAlerts = true
  const key = `mo3en.alerts.${state.user.uid}`
  try {
    const seen = Object.fromEntries(Object.entries(readLocal(key, {})).filter(([, stamp]) => now - stamp < 14 * 86_400_000))
    const alerts = pendingAlerts(state.items, now, state.timeZone, state.preferences)
    const titles = { tomorrow: 'تذكيرات الغد', today: 'تذكيرات اليوم', lead: 'مواعيد قريبة', due: 'حان الموعد' }
    const message = list => list.map(alert => alert.item.title).slice(0, 3).join('، ') + (list.length > 3 ? ` وغيرها (${list.length - 3})` : '')
    for (const [kind, title] of Object.entries(titles)) {
      const group = alerts.filter(alert => alert.kind === kind)
      const fresh = group.filter(alert => !seen[`screen:${alert.id}`])
      if (fresh.length) toast(`${title} · ${message(fresh)}`)
      for (const alert of fresh) seen[`screen:${alert.id}`] = now.getTime()
      const system = group.filter(alert => !seen[`system:${alert.id}`])
      if (system.length && await sendSystemNotification(title, message(system), system.map(alert => alert.id).join('|').slice(0, 220))) {
        for (const alert of system) seen[`system:${alert.id}`] = now.getTime()
      }
    }
    localStorage.setItem(key, JSON.stringify(seen))
  } finally {
    deliveringAlerts = false
  }
}

function disposeEditor() {
  noteEditor?.destroy()
  noteEditor = null
  originalNote = null
}

dialog.addEventListener('close', () => {
  if (!dialog.open) disposeEditor()
})

function readNote(note, count = true) {
  openDialog(readerTitle(note), noteReader(note, state))
  originalNote = note
  if (state.notes.some(n => n.id === note.id)) body.querySelector('.note-reader').dataset.confirmed = 'true'
  dialog.scrollTop = 0
  if (count) void backend.openNote(note.id).catch(error => toast(errorMessage(error)))
}

function refreshReader(notesChanged = false) {
  const reader = body.querySelector('.note-reader')
  if (!reader) return
  const note = state.notes.find(entry => entry.id === reader.dataset.id)
  // Firestore may emit a newly linked task before the corresponding note snapshot.
  if (!note) {
    if (notesChanged && reader.dataset.confirmed) dialog.close()
    return
  }
  if (note.updatedAt === originalNote?.updatedAt) reader.dataset.confirmed = 'true'
  if (notesChanged && note.updatedAt > originalNote?.updatedAt) { readNote(note, false); return }
  const target = reader.querySelector('.note-relations')
  const markup = relatedMarkup(originalNote, state)
  if (target.innerHTML !== markup) {
    const active = target.contains(document.activeElement) && document.activeElement.dataset.id
    target.innerHTML = markup
    if (active) focusControl(`.note-related-row[data-id="${CSS.escape(active)}"]`)
  }
}

async function showNote(note) {
  if (!requireAccount()) return
  openDialog(note ? 'تعديل الملاحظة' : 'ملاحظة جديدة', noteForm(note, state))
  originalNote = note
  const form = body.querySelector('form')
  bindPrivacyHint(form)
  const save = form.querySelector('[type="submit"]')
  save.disabled = true
  try {
    const editor = await mountEditor(form)
    if (!form.isConnected || !dialog.open) { editor?.destroy(); return }
    editor.links = bindLinks(form, state, note, editor)
    noteEditor = editor
    save.disabled = false
  } catch (error) {
    console.error('Note form initialization', error.name)
    form.querySelector('.form-error').textContent = 'تعذّر إعداد النموذج. انسخ نصك قبل تحديث الصفحة.'
  }
}

function bindPrivacyHint(form) {
  function refresh() {
    const shared = isSpace(form.elements.category.value)
    const connections = form.querySelector('.note-connections')
    if (connections) connections.hidden = shared
    form.querySelector('.share-hint').hidden = !shared
    form.querySelector('[type=submit]').textContent = shared ? 'حفظ للمجموعة' : 'حفظ'
  }
  form.elements.category.addEventListener('change', refresh)
  refresh()
}

function openDialog(title, markup) {
  disposeEditor()
  dialogVersion += 1
  body.innerHTML = `<div class="dialog-heading"><h2 id="dialog-title">${e(title)}</h2><button type="button" class="icon-button" data-action="close" aria-label="إغلاق">${icon('x')}</button></div>${markup}`
  dialog.setAttribute('aria-labelledby', 'dialog-title')
  body.querySelectorAll('input[type=date], input[name=hijri]').forEach(field=>{
    const guide=document.createElement('span')
    guide.className='date-guide'
    field.after(guide)
    const update=()=>{
      const lunar=field.name==='hijri'
      const parts=field.value.split('-')
      const valid=parts.length===3 && parts.every(x=>/^\d+$/.test(x))
      const digits=valid ? (lunar ? parts : parts.reverse()).join('/') : ''
      guide.innerHTML=`<bdi dir="ltr">${digits}</bdi><small dir="ltr">${lunar?'YYYY / MM / DD':'DD / MM / YYYY'}</small>`
    }
    field.addEventListener('input',update)
    field.addEventListener('focus',update)
    update()
  })
  if (!dialog.open) dialog.showModal()
  body.querySelector('input:not([type="checkbox"]):not([hidden] *), select, .primary')?.focus()
}

function requireAccount() {
  if (!state.user) { showAuth(); return false }
  return true
}

function showItem(item = null, draft = null, selected = state.selected) {
  if (!requireAccount()) return
  const isTask = (item?.kind || state.tab) === 'tasks'
  openDialog(item ? (isTask ? 'تعديل المهمة' : 'تعديل التذكير') : (isTask ? 'مهمة جديدة' : 'تذكير جديد'), itemFormMarkup({...state,selected}, item, new Date()))
  const form = body.querySelector('form')
  if (draft) for (const [name, value] of Object.entries(draft)) {
    const field = form.elements[name]
    if (name === 'category' && draft.added && ![...field.options].some(option => option.value === value)) {
      field.add(new Option(draft.added, value))
    }
    if (field?.type === 'checkbox') field.checked = value
    else if (field) field.value = value
  }
  enhanceItemForm(form, state)
  bindPrivacyHint(form)
}

function showCategories() {
  const privateOnly = Boolean(categoryReturn?.item)
  const categories = categoriesFor(state, state.tab).filter(c => !privateOnly || !c.shared)
  openDialog('تصنيفات ' + kindNames[state.tab], categoryFormMarkup(categories, privateOnly, state.excluded[state.tab]))
  const toggle = body.querySelector('[name=shared]')
  if (toggle) toggle.onchange = () => { body.querySelector('[data-shared-info]').hidden = !toggle.checked }
}

function closeDialog() {
  if (categoryReturn && body.querySelector('[data-form="category"]')) {
    const { item, draft } = categoryReturn
    categoryReturn = null
    showItem(item, draft)
    return
  }
  categoryReturn = null
  dialog.close()
}

function showAuth(mode = 'signin') {
  if (state.user) {
    const user=state.user
    const stamp=date=>date ? gregorian(new Date(date),{day:'numeric',month:'long',year:'numeric',timeZone:state.timeZone}) : '—'
    openDialog('حسابي', `<form class="form profile" data-form="profile">
      <div class="account-head"><span>${icon('user-round')}</span><div><strong>${e(user.displayName || 'حساب معين')}</strong><p dir="ltr">${e(user.email)}</p></div></div>
      <label>اسم العرض<input name="displayName" maxlength="60" value="${e(user.displayName)}" autocomplete="nickname" placeholder="اسمك"></label>
      <div class="profile-facts"><p>تاريخ الانضمام <b>${stamp(user.metadata.creationTime)}</b></p><p>آخر تسجيل دخول <b>${stamp(user.metadata.lastSignInTime)}</b></p>
        <p>المدينة <b>${e(cityName())}</b></p><p>البريد الإلكتروني <b>${user.emailVerified?'موثّق':'غير موثّق'}</b></p></div>
      <div class="account-links"><button class="button" type="button" data-action="copy-id">${icon('copy')} نسخ معرّف الدعوة</button>
        <button class="button" type="button" data-action="password-help">تغيير كلمة المرور</button></div>
      ${desktop ? '<p class="muted">إدارة اتصالات MCP من متصفحك عبر <bdi>mo3en.app/connect</bdi></p>' : '<a href="./connect.html" class="button">إدارة اتصالات MCP</a>'}
      <p class="form-note">${useEmulators ? 'بيئة اختبار محلية' : 'تتم مزامنة مخططاتك مع حساب معين.'}</p>
      ${errorField}<div class="form-actions"><button type="button" class="text-button danger" data-action="signout">تسجيل الخروج</button>
      <button type="submit" class="button primary">حفظ الاسم</button></div></form>`)
    return
  }
  const reset = mode === 'reset'
  const signup = mode === 'signup'
  const title = reset ? 'استعادة كلمة المرور' : signup ? 'إنشاء حساب' : 'تسجيل الدخول'
  openDialog(title, `<form class="form" data-form="auth" data-mode="${mode}">
    <label>البريد الإلكتروني<input name="email" type="email" dir="ltr" autocomplete="email" required></label>
    ${reset ? '' : `<label>كلمة المرور<input name="password" type="password" dir="ltr" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="6" required></label>`}
    <div class="chips">
      <button type="button" class="text-button" data-action="${signup || reset ? 'signin' : 'signup'}">${signup || reset ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}</button>
      ${!reset && !signup ? '<button type="button" class="text-button" data-action="reset">نسيت كلمة المرور؟</button>' : ''}
    </div>
    ${errorField}${actionRow(reset ? 'إرسال رابط الاستعادة' : title)}
  </form>`)
}

async function showSettings() {
  const options = desktop && await desktop.getSettings()
  openDialog('الإعدادات', `<form class="form" data-form="settings">
    <fieldset class="settings-group"><legend>المظهر والساعة</legend>
    <label>المظهر<select name="theme"><option value="light">نهاري</option><option value="dark" ${state.preferences.theme==='dark'?'selected':''}>ليلي</option></select></label>
    ${checkField('hour24', 'عرض الساعة بنظام 24 ساعة', state.preferences.hour24)}
    ${checkField('weather', 'الغيوم والمطر حسب طقس المدينة', effects.weather)}
    ${checkField('moon', 'إظهار القمر على الساعة', effects.moon)}
    ${snow.available() ? checkField('snow','ثلوج الشتاء على كامل الصفحة',snow.active()) : ''}
    <button type="button" class="text-button" data-action="location">${icon('map-pin')} ${e(cityName())} · تغيير المدينة</button>
    </fieldset>
    <fieldset class="settings-group"><legend>التقويم على هذا الجهاز</legend>
    ${checkField('hijri','التاريخ الهجري مع الميلادي',readLocal('mo3en.showHijri',false))}
    ${checkField('discover','المناسبات والظواهر الفلكية',readLocal('mo3en.discover',false))}
    </fieldset>
    <fieldset class="settings-group"><legend>التذكيرات والإشعارات</legend>
    ${checkField('smart', 'ترجيح أهمية التذكيرات عند تساوي مواعيدها', state.preferences.smart)}
    ${checkField('alerts', 'تنبيه إضافي قبل التذكيرات المحددة بوقت وعند موعدها', state.preferences.alerts)}
    <label>التنبيه قبل التذكير المحدد بوقت<select name="lead">
      ${[0, 5, 10, 15, 30, 60].map(minutes => `<option value="${minutes}" ${minutes === state.preferences.lead ? 'selected' : ''}>${minutes ? `${minutes} دقيقة` : 'عند الموعد فقط'}</option>`).join('')}
    </select></label>
    <div class="settings-group">
      <p class="form-note">تنبيهات الغد واليوم تلقائية عند 9 صباحًا، أو في موعد التذكير إذا كان أبكر. أبقِ معين شغّالًا لاستقبالها.</p>
      <button class="button" type="button" data-action="test-notification">${icon('bell')} ${desktop ? 'جرّب إشعار سطح المكتب' : 'فعّل وجرّب إشعار النظام'}</button>
    </div>
    </fieldset>
    ${options ? `<fieldset class="settings-group"><legend>سطح المكتب</legend>
      ${checkField('secondary', 'الفتح على الشاشة الثانية', options.secondary)}
      ${nativeDisplay ? `<label>وضع العرض عند فتح معين<select name="displayMode">${Object.entries(displayModes).map(([value, label]) => `<option value="${value}" ${value === options.displayMode ? 'selected' : ''}>${label}</option>`).join('')}</select></label>` : checkField('fullscreen', 'ملء الشاشة عند فتح معين', options.fullscreen)}
      ${checkField('background', 'الفتح بدون سحب التركيز من النافذة الحالية', options.background)}
      <label class="toggle"><input type="checkbox" name="startup" ${options.startup ? 'checked' : ''} ${options.canStart ? '' : 'disabled'}> التشغيل مع ويندوز</label>
      ${options.canStart ? '' : '<p class="form-note">خيار التشغيل مع ويندوز متاح بعد تثبيت معين.</p>'}
    </fieldset>` : ''}
    ${errorField}${actionRow('حفظ الإعدادات')}
  </form>`)
}

function showLocation() {
  openDialog('مدينة الساعة والصلاة', `<form class="form" data-form="location">
    <button type="button" class="button" data-action="locate">${icon('locate-fixed')} استخدم موقعي الدقيق</button>
    <p class="form-note">تتبع الساعة والتقويم توقيت المدينة. عند استخدام موقعك الدقيق يُستخدم أيضًا للتعرّف على اسم المدينة.</p>
    <label>مدينة سعودية<select name="city"><option value="">اختر مدينة</option>
      ${cities.map((city, index) => `<option value="${index}" ${city.name === cityName() ? 'selected' : ''}>${city.name}</option>`).join('')}
    </select></label>
    <div class="form-row">
      <label>خط العرض<input type="number" name="latitude" min="-90" max="90" step="any" dir="ltr" placeholder="24.7136"></label>
      <label>خط الطول<input type="number" name="longitude" min="-180" max="180" step="any" dir="ltr" placeholder="46.6753"></label>
    </div>
    <label>اسم المدينة عند إدخال الإحداثيات<input name="cityName" maxlength="60" placeholder="اسم المدينة"></label>
    <p class="form-note">حساب أم القرى. الإقامة تقديرية بعد 10 دقائق للفجر والمغرب و20 دقيقة لبقية الصلوات.</p>
    ${errorField}${actionRow('حفظ الموقع')}
  </form>`)
}

function applyLocation(value) {
  cityVersion += 1
  location = value
  state.timeZone = knownZone()
  localStorage.setItem(cityStorageKey, JSON.stringify(value))
  prayers = []
  weather = null
  skyError = false
  if (!state.user) return
  void refreshSky()
  tick()
  renderCalendar()
  renderPanel()
}

async function setLocation(value) {
  await desktop?.saveCity?.(value)
  applyLocation(value)
  dialog.close()
  toast('تم حفظ المدينة على هذا الجهاز')
}

async function restoreDesktopCity() {
  const version = cityVersion
  const saved = await desktop.getCity()
  if (version !== cityVersion) return
  if (saved) applyLocation(saved)
  else {
    const existing = readLocal(cityStorageKey, null)
    if (existing) await desktop.saveCity(existing)
  }
}

function locate(button) {
  const status = body.querySelector('.form-error')
  if (!navigator.geolocation) {
    status.textContent = 'الموقع الدقيق غير متاح هنا. اختر مدينة أو أدخل الإحداثيات.'
    return
  }
  button.disabled = true
  const version = dialogVersion
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    if (!dialog.open || version !== dialogVersion) return
    const point = { latitude: coords.latitude, longitude: coords.longitude }
    const name = await currentCity(point).catch(() => 'موقعي')
    if (dialog.open && version === dialogVersion) {
      try { await setLocation({ ...point, name }) }
      catch {
        button.disabled = false
        status.textContent = 'تعذّر حفظ المدينة. جرّب مرة أخرى.'
      }
    }
  }, () => {
    if (dialog.open && version === dialogVersion) {
      button.disabled = false
      status.textContent = 'تعذّر الحصول على موقعك. اختر مدينة أو أدخل الإحداثيات.'
    }
  }, { enableHighAccuracy: true, timeout: 12_000, maximumAge: 300_000 })
}

function showDelete(group, item) {
  openDialog('تأكيد الحذف', `<form class="form" data-form="delete" data-group="${group}" data-id="${e(item.id)}">
    <p>حذف «${e(item.title)}»؟${item.shared ? ' سيُحذف هذا العنصر لدى كل الأعضاء.' : group === 'categories' ? ' ستبقى العناصر المرتبطة به.' : ''}</p>
    ${errorField}${actionRow('تأكيد الحذف')}
  </form>`)
}

function errorMessage(error) {
  if (error.code === 'auth/configuration-not-found' || error.message?.includes('CONFIGURATION_NOT_FOUND')) {
    return 'خدمة تسجيل الدخول لم تُفعّل بعد في مشروع Firebase.'
  }
  const message = {
    'auth/invalid-credential': 'تحقّق من البريد الإلكتروني وكلمة المرور.',
    'auth/email-already-in-use': 'البريد الإلكتروني مسجّل مسبقًا.',
    'auth/invalid-email': 'أدخل بريدًا إلكترونيًا صالحًا.',
    'auth/weak-password': 'اختر كلمة مرور من ست خانات على الأقل.',
    'auth/operation-not-allowed': 'تسجيل الدخول بالبريد الإلكتروني غير مفعّل في Firebase.',
    'auth/network-request-failed': 'تعذّر الاتصال. حاول مجددًا.',
    'permission-denied': 'تعذّر الوصول إلى البيانات. تحقّق من قواعد Firestore.'
  }[error.code]
  if (message) return message
  return /^[\u0600-\u06ff]/.test(error.message || '') ? error.message : 'تعذّر إتمام العملية. حاول مجددًا.'
}

async function submit(form) {
  const kind = form.dataset.form
  const fields = form.elements
  const id = form.dataset.id
  const current = state.items.find(item => item.id === id)
  switch (kind) {
    case 'note': {
      const title = fields.title.value.trim()
      if (!title) throw new Error('اكتب عنوان الملاحظة أولًا.')
      if (!noteEditor) throw new Error('انتظر تحميل المحرر.')
      const markdown = noteEditor.markdown()
      if (markdown.length > 50000) throw new Error('الحد الأقصى للملاحظة 50000 حرف.')
      const value = { title, markdown, size: fields.size.value, category: fields.category.value }
      if (originalNote?.emoji || noteEditor.emoji() !== 'auto') value.emoji = noteEditor.emoji()
      const { ids, tasks } = noteEditor.links.save()
      if (ids.length || originalNote?.linkedIds) {
        if (isSpace(value.category)) throw new Error('أزل الروابط الشخصية قبل المشاركة أو اختر تصنيفًا خاصًا.')
        value.linkedIds = ids
      }
      const saved = await backend.saveNote(id, value, originalNote, tasks)
      if (form.isConnected && dialog.open) readNote(saved, false)
      toast('تم حفظ الملاحظة')
      return
    }
    case 'reminder':
    case 'task': {
      const value = itemValue(form, current, dateKey(new Date(), state.timeZone))
      if (id) await backend.updateItem(id, value)
      else await backend.put('items', crypto.randomUUID(), value)
      toast(kind === 'task' ? 'تم حفظ المهمة' : 'تم حفظ التذكير')
      break
    }
    case 'category': {
      const title = fields.title.value.trim()
      if (!title) throw new Error('اكتب اسم التصنيف أولًا.')
      if (categoriesFor(state, state.tab).some(category => category.title === title)) throw new Error('هذا التصنيف موجود بالفعل.')
      const shared = fields.shared?.checked
      const id = (shared ? 's_' : '') + crypto.randomUUID()
      const data = { title, kind: state.tab, color: nextColor(state.categories) }
      if (shared) await backend.createSpace(id, data)
      else await backend.put('categories', id, data)
      if (shared && !categoryReturn) {
        const category = { ...data, id, owner: state.user.uid }
        openDialog(title, membersMarkup(state, category))
        return
      }
      if (categoryReturn) {
        categoryReturn.draft.category = id
        categoryReturn.draft.added = title + (shared ? ' · مشترك' : '')
      }
      closeDialog()
      toast('تمت إضافة التصنيف')
      return
    }
    case 'invite': {
      const recipient = fields.recipient.value.trim()
      if (state.outgoing.some(i => i.space === id && i.recipient === recipient)) throw new Error('هذا المستخدم عضو أو لديه دعوة بالفعل.')
      try { await backend.invite(id, recipient) }
      catch (error) {
        if (error.code === 'permission-denied') throw new Error('تحقّق من المعرّف واطلب من صديقك فتح معين أولًا.')
        throw error
      }
      fields.recipient.value = ''
      toast('أُرسلت الدعوة')
      return
    }
    case 'goalGroups': {
      const title = fields.title.value.trim()
      if (!title) throw new Error('اكتب اسم المجموعة.')
      if (state.goalGroups.some(group => group.id !== id && group.title === title)) throw new Error('اسم المجموعة مستخدم.')
      await backend.put('goalGroups', id || crypto.randomUUID(), { title })
      break
    }
    case 'goals': {
      const { goal, newGroup } = goalValues(form, state.goalGroups)
      await backend.saveGoal(id || crypto.randomUUID(), goal, Number(form.dataset.version) || undefined, newGroup)
      toast('تم حفظ الهدف')
      break
    }
    case 'auth': {
      if (!backend) throw new Error('جارٍ الاتصال بـ Firebase. حاول خلال لحظات.')
      const email = fields.email.value.trim()
      if (form.dataset.mode === 'reset') {
        await backend.resetPassword(email)
        toast('تم طلب رابط الاستعادة. راجع بريدك الإلكتروني.')
      } else {
        const method = form.dataset.mode === 'signup' ? 'signUp' : 'signIn'
        await backend[method](email, fields.password.value)
        toast('تم تسجيل الدخول')
      }
      break
    }
    case 'delete':
      if (form.dataset.group === 'categories' && categoriesFor(state, otherKind(state.tab)).some(category => category.id === id)) {
        await backend.put('categories', id, { kind: otherKind(state.tab) })
      } else await backend.remove(form.dataset.group, id)
      if (form.dataset.group === 'categories') { showCategories(); toast('تم حذف التصنيف'); return }
      toast('تم الحذف')
      break
    case 'profile':
      await backend.renameAccount(fields.displayName.value.trim())
      renderAccount()
      toast('تم حفظ اسم العرض')
      break
    case 'password-link':
      await backend.resetPassword(state.user.email)
      toast('أُرسل رابط تغيير كلمة المرور إلى بريدك')
      break
    case 'settings':
      if (!requireAccount()) return
      await backend.put('preferences', 'main', { theme:fields.theme.value, hour24: fields.hour24.checked, smart: fields.smart.checked, alerts: fields.alerts.checked, lead: Number(fields.lead.value) })
      Object.assign(effects,{weather:fields.weather.checked,moon:fields.moon.checked})
      localStorage.setItem('mo3en.effects',JSON.stringify(effects))
      localStorage.setItem('mo3en.showHijri',JSON.stringify(fields.hijri.checked))
      localStorage.setItem('mo3en.discover',JSON.stringify(fields.discover.checked))
      if (fields.snow) snow.set(fields.snow.checked)
      if (desktop) await desktop.saveSettings({
        secondary: fields.secondary.checked,
        ...(nativeDisplay ? { displayMode: fields.displayMode.value } : { fullscreen: fields.fullscreen.checked }),
        background: fields.background.checked, startup: fields.startup.checked
      })
      lastMinute = -1
      tick()
      toast('تم حفظ الإعدادات')
      break
    case 'location': {
      const custom = fields.latitude.value !== '' || fields.longitude.value !== ''
      if (custom && (fields.latitude.value === '' || fields.longitude.value === '')) throw new Error('أدخل خطي العرض والطول معًا.')
      const value = custom ? { name: fields.cityName.value.trim() || 'موقع مخصص', latitude: Number(fields.latitude.value), longitude: Number(fields.longitude.value) }
        : fields.city.value === '' ? null : cities[Number(fields.city.value)]
      if (!value) throw new Error('اختر مدينة أو أدخل الإحداثيات.')
      await setLocation(value)
      return
    }
  }
  if (form.isConnected) dialog.close()
}

function focusControl(selector) {
  document.querySelector(selector)?.focus({ preventScroll: true })
}

function updateDisplayVisibility() {
  displayMenu.hidden = !state.user && (!nativeDisplay || activeDisplay === 'windowed')
  $('#window-bar').hidden = !nativeDisplay || activeDisplay !== 'windowed'
}

function renderDisplay(mode) {
  activeDisplay = mode
  document.documentElement.dataset.displayMode = mode
  $('#display-options').innerHTML = Object.entries(displayModes).map(([value, label]) =>
    `<button type="button" data-action="display-mode" data-mode="${value}" aria-pressed="${mode === value}">${label}${mode === value ? icon('check') : ''}</button>`).join('')
  updateDisplayVisibility()
}

async function changeDisplay(mode) {
  displayMenu.open = false
  if (nativeDisplay) {
    renderDisplay(await desktop.setDisplayMode(mode))
    return
  }
  if (mode === 'fullscreen') {
    if (desktop?.toggleFullscreen) renderDisplay(await desktop.toggleFullscreen() ? 'fullscreen' : 'windowed')
    else if (document.fullscreenEnabled) {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
    } else toast('افتح معين في تبويب مستقل لاستخدام ملء الشاشة.')
    return
  }
  wideWeb = mode === 'workarea'
  localStorage.setItem('mo3en.wide', JSON.stringify(wideWeb))
  if (document.fullscreenElement) await document.exitFullscreen()
  renderDisplay(mode)
}

function toggleExcluded(id) {
  const hidden = new Set(state.excluded[state.tab] || [])
  if (hidden.has(id)) hidden.delete(id)
  else hidden.add(id)
  state.excluded[state.tab] = [...hidden]
  state.categoryIds = state.categoryIds.filter(key => key !== id)
  state.pastLimit = 1
  renderPanel()
  renderCalendar()
  try { localStorage.setItem('mo3en.excluded.' + state.user.uid, JSON.stringify(state.excluded)) }
  catch { toast('تغيّر العرض لهذه الجلسة فقط') }
  return hidden.has(id)
}

async function action(button) {
  const { action, id, date } = button.dataset
  const item = state.items.find(record => record.id === id)
  switch (action) {
    case 'hour-format':
      await backend.put('preferences','main',{hour24:!state.preferences.hour24})
      break
    case 'password-help':
      openDialog('تغيير كلمة المرور',`<form class="form" data-form="password-link"><p>نرسل رابط تغيير كلمة المرور إلى <bdi>${e(state.user.email)}</bdi></p>${errorField}${actionRow('إرسال الرابط')}</form>`)
      break
    case 'inbox': openDialog('الوارد', inboxMarkup(state)); break
    case 'copy-id':
      await navigator.clipboard.writeText(state.user.uid)
      toast('نُسخ معرّف الدعوة')
      break
    case 'members': {
      const category = state.categories.find(c => c.id === id && c.shared)
      if (category) openDialog(category.title, membersMarkup(state, category))
      break
    }
    case 'accept': {
      const invitation = state.incoming.find(i => i.id === id)
      if (!invitation) break
      await backend.accept(id)
      toast('انضممت إلى «' + invitation.category.title + '» في ' + kindNames[invitation.category.kind])
      break
    }
    case 'leave':
    case 'withdraw': {
      const leaving = action === 'leave'
      const member = state.outgoing.find(i => i.id === id && i.status === 'accepted')
      if ((leaving || member) && !button.dataset.confirm) {
        button.dataset.confirm = '1'
        button.textContent = leaving ? 'تأكيد المغادرة' : 'تأكيد الإزالة'
        return
      }
      await backend.withdraw(id)
      if (leaving) dialog.close()
      toast(leaving ? 'غادرت التصنيف' : member ? 'أُزيل العضو' : 'أُغلقت الدعوة')
      break
    }
    case 'journal':
      if (state.journal === button.dataset.view) break
      state.journal = button.dataset.view
      renderPanel(true)
      focusControl(`[data-action="journal"][data-view="${state.journal}"]`)
      break
    case 'group-new':
    case 'edit-group': openDialog(id ? 'تعديل المجموعة' : 'مجموعة أهداف جديدة', groupForm(state.goalGroups.find(g => g.id === id))); break
    case 'goal-new':
    case 'edit-goal': {
      const goal = action === 'edit-goal' ? state.goals.find(g => g.id === id) : null
      openDialog(goal ? 'تعديل الهدف' : 'هدف جديد', goalForm(state, goal, id))
      bindGoal(body.querySelector('form'))
      break
    }
    case 'goal-remove': {
      const form = button.closest('form')
      const group = form.dataset.form
      if (!button.dataset.confirm) {
        button.textContent = group === 'goals' ? 'تأكيد حذف الهدف' : 'تأكيد الحذف وإبقاء الأهداف بدون مجموعة'
        button.dataset.confirm = '1'
        return
      }
      await backend.remove(group, form.dataset.id)
      if (button.isConnected) dialog.close()
      break
    }
    case 'step': {
      const goal = state.goals.find(g => g.id === id)
      if (!goal) break
      button.disabled = true
      const { title, deadline, group, updatedAt } = goal
      const steps = goal.steps.map((s,i) => i === Number(button.dataset.index) ? { ...s, done: !s.done } : s)
      try {
        await backend.saveGoal(id, { title, group, deadline, steps, progress: goalProgress({ steps }) }, updatedAt)
      } finally { button.disabled = false }
      break
    }
    case 'note-new': await showNote(); break
    case 'note-open':
    case 'note-edit': {
      const note = action === 'note-edit' ? originalNote : state.notes.find(record => record.id === id)
      if (note && action === 'note-open') readNote(note)
      else if (note) await showNote(note)
      break
    }
    case 'task-visibility': {
      const key = button.dataset.status
      state.taskVisibility[key] = !state.taskVisibility[key]
      localStorage.setItem('mo3en.taskVisibility', JSON.stringify(state.taskVisibility))
      renderPanel()
      renderCalendar()
      focusControl(`[data-action="task-visibility"][data-status="${key}"]`)
      break
    }
    case 'task-view':
      state.taskView = button.dataset.view
      localStorage.setItem('mo3en.taskView', JSON.stringify(state.taskView))
      renderPanel()
      focusControl(`[data-view="${state.taskView}"]`)
      break
    case 'import-category': {
      const source = importableCategories(state, state.tab).find(category => category.id === id)
      if (!source) break
      const form = button.closest('form')
      const newId = crypto.randomUUID()
      button.disabled = true
      try {
        await backend.put('categories', newId, { kind: state.tab, title: source.title, color: categoryColor(source) })
        if (!form.isConnected) break
        form.elements.category.add(new Option(source.title, newId, false, true))
        form.elements.category.dispatchEvent(new Event('change', { bubbles: true }))
        const details = button.closest('details')
        button.remove()
        if (!details.querySelector('button')) details.remove()
        toast('تم استيراد التصنيف')
      } finally { button.disabled = false }
      break
    }
    case 'add': showItem(); break
    case 'edit': if (item) showItem(item); break
    case 'exclude': {
      const hidden = toggleExcluded(id)
      button.setAttribute('aria-pressed', String(hidden))
      button.innerHTML = hidden ? icon('eye-off') + ' إظهار' : icon('eye') + ' إخفاء'
      break
    }
    case 'filter':
      state.categoryIds = !id ? [] : state.categoryIds.includes(id)
        ? state.categoryIds.filter(category => category !== id) : [...state.categoryIds, id]
      state.pastLimit = 1
      renderPanel()
      renderCalendar()
      focusControl(`[data-action="filter"][data-id="${CSS.escape(id)}"]`)
      break
    case 'older':
      state.pastLimit += reminderPageSize
      renderPanel()
      focusControl('[data-action="older"], #reminder-history-list:first-child [data-action="edit"]')
      break
    case 'smart':
      if (requireAccount()) {
        const smart = !state.preferences.smart
        await backend.put('preferences', 'main', { smart })
        focusControl('[data-action="smart"]')
        toast(smart ? 'يُقدَّم النوع الأهم عند تساوي المواعيد' : 'الترتيب حسب الموعد')
      }
      break
    case 'complete':
      if (item?.kind === 'tasks' && requireAccount()) {
        const done = !taskCompleted(item)
        button.disabled = true
        try {
          await backend.complete(item.id, done)
        } finally {
          button.disabled = false
        }
        if (!dialog.open) focusControl('.agenda-panel [data-action="complete"], .agenda-panel [data-action="add"]')
        toast(done ? 'تم إنهاء المهمة' : 'أُعيدت المهمة إلى القائمة')
      }
      break
    case 'categories': {
      if (!requireAccount()) break
      const form = button.closest('form')
      categoryReturn = form ? {
        item: button.dataset.return === 'new' ? null : state.items.find(record => record.id === button.dataset.return),
        draft: Object.fromEntries([...form.elements].filter(field => field.name).map(field => [field.name, field.type === 'checkbox' ? field.checked : field.value]))
      } : null
      showCategories()
      break
    }
    case 'confirm-delete':
      if (originalNote) {
        body.querySelector('.note-confirm').hidden = false
        body.querySelector('.form-actions').hidden = true
        focusControl('[data-action="cancel-note-delete"]')
      } else if (item) showDelete('items', item)
      break
    case 'cancel-note-delete':
      body.querySelector('.note-confirm').hidden = true
      body.querySelector('.form-actions').hidden = false
      break
    case 'delete-note':
      if (originalNote) {
        button.disabled = true
        try {
          await backend.remove('notes', originalNote.id)
          if (button.isConnected) dialog.close()
          toast('تم حذف الملاحظة')
        } finally { button.disabled = false }
      }
      break
    case 'confirm-category': {
      const category = state.categories.find(record => record.id === id)
      if (category) showDelete('categories', category)
      break
    }
    case 'calendar-expand':
    case 'date-info':
    case 'moon-info':
      expandedCalendar(state, location, action === 'calendar-expand' ? false : action, item => {
        changeTab(item.kind)
        showItem(item)
      })
      break
    case 'month': {
      const month = asDate(`${state.month}-01`)
      month.setMonth(month.getMonth() + Number(button.dataset.delta))
      state.month = dateKey(month).slice(0, 7)
      renderCalendar()
      focusControl(`[data-action="month"][data-delta="${button.dataset.delta}"]`)
      break
    }
    case 'day':
    case 'today':
      if (state.tab === 'notes') changeTab(state.calendarTasks ? 'tasks' : 'reminders')
      state.selected = action === 'today' ? dateKey(new Date(), state.timeZone) : state.selected === date ? '' : date
      state.pastLimit = 1
      if (state.selected) state.month = state.selected.slice(0, 7)
      renderCalendar()
      renderPanel()
      focusControl(action === 'today' ? '[data-action="today"]' : `[data-date="${date}"]`)
      break
    case 'calendar-mode':
      state.calendarTasks = !state.calendarTasks
      if (state.calendarTasks) changeTab('tasks')
      renderCalendar()
      focusControl('[data-action="calendar-mode"]')
      break
    case 'clear-date': state.selected = ''; state.pastLimit = 1; renderPanel(); renderCalendar(); focusControl('[data-action="add"]'); break
    case 'close':
      if (body.querySelector('[data-form="delete"][data-group="categories"]')) showCategories()
      else closeDialog()
      break
    case 'signup': showAuth('signup'); break
    case 'signin': showAuth(); break
    case 'reset': showAuth('reset'); break
    case 'signout': await backend.signOut(); dialog.close(); toast('تم تسجيل الخروج'); break
    case 'suggest-time': button.closest('form').elements.time.value = button.dataset.time; break
    case 'location': showLocation(); break
    case 'locate': locate(button); break
    case 'prayer-schedule':
      showPrayerSchedule = !showPrayerSchedule
      clock.classList.toggle('prayer-expanded', showPrayerSchedule)
      $('#clock-display').inert = showPrayerSchedule
      $('#prayer-schedule').inert = !showPrayerSchedule
      button.setAttribute('aria-expanded', showPrayerSchedule)
      button.textContent = showPrayerSchedule ? 'عرض الساعة' : 'عرض الكل'
      renderSky(new Date())
      break
    case 'display-mode': await changeDisplay(button.dataset.mode); break
    case 'window-control': await desktop?.windowControl?.(button.dataset.control); break
    case 'test-notification': {
      const status = await requestSystemNotifications()
      if (status !== 'granted') { toast('اسمح بالإشعارات من إعدادات الموقع في المتصفح.'); break }
      const shown = await sendSystemNotification('تنبيه تجريبي من معين', 'تنبيهات اليوم والغد جاهزة.', 'mo3en-system-test')
      toast(shown ? 'أُرسل إشعار تجريبي إلى النظام' : 'تعذّر إرسال إشعار إلى النظام')
      void checkAlerts(new Date())
      break
    }
  }
}

document.addEventListener('click', event => {
  if (displayMenu.open && !event.target.closest('#display-menu')) displayMenu.open = false
  const tab = event.target.closest('[data-tab]')
  if (tab) changeTab(tab.dataset.tab)
  const button = event.target.closest('[data-action]')
  if (button) action(button).catch(error => toast(errorMessage(error)))
})
$('#account').addEventListener('click', () => showAuth())
$('#settings').addEventListener('click', () => showSettings().catch(error => toast(errorMessage(error))))
document.addEventListener('fullscreenchange', () => renderDisplay(document.fullscreenElement ? 'fullscreen' : wideWeb ? 'workarea' : 'windowed'))
desktop?.onDisplayMode?.(renderDisplay)
if (desktop) {
  $('.brand').href = window.location.pathname
  desktop.getSettings().then(options => {
    renderDisplay(options.activeMode || (options.isFullscreen ? 'fullscreen' : 'windowed'))
    if (options.version) $('#window-label').textContent = `معين ${options.version}${options.usingBundledDashboard ? ' · اللوحة المضمّنة' : ''}`
  }).catch(() => {})
}
if (desktop?.getCity) void restoreDesktopCity().catch(() => {})
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return
  if (displayMenu.open) {
    displayMenu.open = false
    displayMenu.querySelector('summary').focus()
  } else if (nativeDisplay && activeDisplay !== 'windowed') {
    void changeDisplay('windowed').catch(error => toast(errorMessage(error)))
  }
})
$('#theme').addEventListener('click', async () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  try {
    if (state.user) await backend.put('preferences', 'main', { theme })
  } catch (error) { toast(errorMessage(error)) }
})
dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog() })
dialog.addEventListener('submit', async event => {
  event.preventDefault()
  const form = event.target
  const button = form.querySelector('[type="submit"]')
  const error = form.querySelector('.form-error')
  button.disabled = true
  error.textContent = ''
  try { await submit(form) }
  catch (failure) { error.textContent = errorMessage(failure) }
  finally { button.disabled = false }
})
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick() })
$('.section-switch').addEventListener('keydown', event => {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const tabs = [...document.querySelectorAll('[data-tab]')].map(button => button.dataset.tab)
  const offset = event.key === 'ArrowLeft' ? 1 : -1
  const tab = event.key === 'Home' ? tabs[0] : event.key === 'End' ? tabs.at(-1)
    : tabs[(tabs.indexOf(state.tab) + offset + tabs.length) % tabs.length]
  changeTab(tab)
  $(`#tab-${tab}`).focus()
})
hydrateIcons()
renderDisplay(!nativeDisplay && wideWeb ? 'workarea' : 'windowed')
updateState(state)
const backend = cloudStorageBackend(updateState, error => toast(errorMessage(error)))
installMenu({
  desktop,state,exclude:toggleExcluded,notify:toast,confirmRemoval:item=>showDelete('items',item),
  create(kind,day,id) {
    if (!state.user) return
    dismissCalendar()
    if (kind === 'goals'||kind === 'notes') {
      state.journal = kind
      changeTab('notes')
      renderPanel()
      stage.querySelector('.create-action')?.click()
    } else {
      changeTab(kind)
      showItem(id ? state.items.find(i=>i.id===id) : null,null,day || state.selected)
    }
  }
})
setInterval(tick, 15_000)
setInterval(() => updateReminderTimers(Date.now()), 1_000)
