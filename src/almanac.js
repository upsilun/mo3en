import { arabicLocale, asDate, dateKey, atTime, gregorian, addDays } from './dates.js'
import { categoryColor, escaped as e, icon } from './ui.js'
import { calendarRecords } from './board.js'
import { reminderOccurs } from './reminders.js'
import { taskCompleted, taskOnCalendar, taskDeadline } from './tasks.js'
import { dayMoon, skyYear, hijriInfo, seasonAt, stationEvents } from './celestial.js'
import { drawMoon } from './moon.js'
import { readLocal } from './storage.js'

const weekdays = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']
const pad = n => String(n).padStart(2,'0')
const monthName = month => gregorian(asDate(month+'-01'), { month:'long' })
const dayFormatter = new Intl.DateTimeFormat(arabicLocale, { weekday:'long', day:'numeric', month:'long', year:'numeric' })
const longDate = key => dayFormatter.format(asDate(key))
const shortDate = key => gregorian(asDate(key), { day:'numeric', month:'long' })
const colors = { season:'#56a381', festival:'#b78533', eclipse:'#9270cf', phase:'#7183be', station:'#487fa3', goal:'#c97b68' }
const memory = new Map()
let current, stationCache
export function dismissCalendar() { current?.close() }
export function refreshCalendar() { current?.refresh() }

function stationForecast(city) {
  const key = [city.latitude, city.longitude, city.timeZone].join(',')
  if (stationCache?.key === key && stationCache.until > Date.now()) return stationCache.promise
  const promise = new Promise(resolve => {
    const worker = new Worker(new URL('./station-worker.js', import.meta.url), { type:'module' })
    const timer = setTimeout(() => finish(null), 15000)
    function finish(data) { clearTimeout(timer); worker.terminate(); resolve(data) }
    worker.onmessage = event => finish(event.data)
    worker.onerror = () => finish(null)
    worker.postMessage({ latitude:city.latitude, longitude:city.longitude, timeZone:city.timeZone })
  }).catch(() => null)
  stationCache = { key, promise, until: Date.now() + 15 * 60000 }
  return promise
}

function discoveryEvents(year, city) {
  const key = [year,city.latitude,city.longitude,city.timeZone,city.name].join('|')
  if (!memory.has(key)) {
    if (memory.size >= 6) memory.delete(memory.keys().next().value)
    memory.set(key, skyYear(year,city))
  }
  return memory.get(key)
}

function plannerData(state) {
  const categories = new Map(state.categories.map(c => [c.id,c]))
  // Repeated entries have the same local time and metadata across the year.
  const items = calendarRecords(state).map(item => {
    const task = item.kind === 'tasks'
    const category = categories.get(item.category)
    const deadline = task && taskDeadline(item)
    const time = item.time ? state.formatTime(atTime(item.start,item.time,state.timeZone)) : ''
    const done = task && taskCompleted(item)
    const meta = task ? [done ? 'مهمة مكتملة' : 'مهمة', deadline && deadline !== item.start ? shortDate(item.start)+' – '+shortDate(deadline) : ''] :
      [item.type || 'تذكير', time || 'طوال اليوم']
    return { item, title:item.title, type:task ? 'task' : 'reminder', done,
      description:[category?.title, ...meta].filter(Boolean).join(' · '),
      color:category ? categoryColor(category) : task ? '#4e9988' : '#7289c4' }
  }).sort((a,b) => (a.item.time || '24').localeCompare(b.item.time || '24'))
  return key => {
    const records = items.filter(({item,type}) => type === 'task' ? taskOnCalendar(item,key) : reminderOccurs(item,key))
    if (!state.calendarTasks && (state.tab === 'notes' || !state.categoryIds.length)) {
      for (const goal of state.goals.filter(g => g.deadline === key)) records.push({
        type:'goal', title:goal.title, done:goal.progress === 100, description:`موعد الهدف النهائي · ${goal.progress}%`
      })
    }
    return records
  }
}

export function expandedCalendar(state, location, onlyMoon, onEdit) {
  dismissCalendar()
  const city = { ...location, timeZone: state.timeZone }
  let today = dateKey(new Date(), city.timeZone)
  let month = onlyMoon ? today.slice(0,7) : state.month
  let yearly = false
  let hijri = readLocal('mo3en.showHijri', false) === true
  let discover = readLocal('mo3en.discover', false) === true
  let station, waiting = false, detailsDay
  const dialog = document.createElement('dialog')
  const details = document.createElement('dialog')
  dialog.className = 'almanac'
  details.className = 'calendar-details'
  dialog.setAttribute('aria-label','التقويم الموسّع')
  details.setAttribute('aria-labelledby','details-title')
  document.body.append(dialog, details)
  const close = () => {
    if (current?.close !== close) return
    current = null
    for (const d of [details, dialog]) { d.close(); d.remove() }
  }
  const days = new Map()
  const getDay = key => {
    if (!days.has(key)) days.set(key,{key, hijri:hijriInfo(key), entries:[]})
    return days.get(key)
  }

  function indexDays() {
    days.clear()
    const items = plannerData(state)
    const year = Number(month.slice(0,4))
    const first = yearly ? year+'-01-01' : month+'-01'
    const last = yearly ? year+'-12-31' : dateKey(new Date(year, Number(month.slice(5)), 0, 12))
    for (let key = first; key <= last; key = addDays(key,1)) {
      const info = getDay(key)
      info.entries = items(key)
      const holiday = info.hijri.festival
      if (discover && holiday) {
        const [emoji, title, text] = holiday
        info.entries.push({ key, title, emoji, type:'festival',
          description: text + ' الموعد تقديري وفق تقويم أم القرى، ويُعتمد الإعلان الرسمي لدخول الشهر.' })
      }
    }
    if (!discover) return
    const events = discoveryEvents(year,city)
    const passes = station ? stationEvents(station,city,state.formatTime) : []
    for (const event of [...events,...passes]) {
      if (days.has(event.key)) getDay(event.key).entries.push(event)
    }
  }

  function stationStatus() {
    if (!discover) return ''
    const cityName = e(city.name)
    if (waiting) return `🛰️ نحسب مرور المحطة فوق ${cityName}…`
    if (!station) return `🛰️ تعذّر تحديث مدار المحطة. <button type="button" data-cal="retry">إعادة المحاولة</button>`
    const end = dateKey(new Date(station.end), city.timeZone)
    const scope = yearly ? month.slice(0,4) : month
    const relevant = station.passes.filter(p => p.key.startsWith(scope) && p.end > Date.now())
    const next = relevant.find(p => p.quality > 0)
    const range = `التوقعات حتى ${shortDate(end)}`
    if (next) return `<button type="button" data-cal="date" data-day="${next.key}">🛰️ أقرب فرصة لرؤية المحطة في ${cityName} · ${shortDate(next.key)}، ${state.formatTime(new Date(next.start))}</button>`
    const within = scope >= today.slice(0,scope.length) && scope <= end.slice(0,scope.length)
    return `🛰️ ${within ? 'لا مرور مرئي متوقّع في ' + cityName + ' ضمن هذه الفترة' : 'مرور المحطة في ' + cityName + ' متاح للأيام القريبة فقط'} · ${range}`
  }

  function ribbon(event, index) {
    const color = event.color || colors[event.type]
    const title = (event.emoji ? event.emoji+' ' : '') + event.title
    return `<span class="ribbon${event.done ? ' completed' : ''}" data-ribbon="${index}" style="--tone:${color}" title="${e(title)}">${e(title)}</span>`
  }
  function cell(key, mini) {
    const {hijri:h, entries} = getDay(key)
    const count = entries.length
    const limit = count > 3 ? 2 : 3
    const title = longDate(key) + (count ? ' · '+entries.map(i => i.title).join('، ') : '')
    const label = `<span class="cell-number">${Number(key.slice(-2))}</span>` +
      (hijri ? `<small>${h.day}${!mini && (h.day === 1 || key.endsWith('-01')) ? ' <span>' + h.month + '</span>' : ''}</small>` : '')
    return `<button type="button" class="al-day${key < today ? ' elapsed' : ''}" data-cal="date" data-day="${key}"
      ${key === today ? 'aria-current="date"' : ''} title="${e(title)}" aria-label="${e(title)}">
      <span class="cell-label">${label}</span>
      ${mini ? `<span class="mini-dots">${entries.slice(0,3).map(i=>`<i style="background:${i.color || colors[i.type]}"></i>`).join('')}</span>` :
      `<span class="cell-strips">${entries.slice(0,limit).map(ribbon).join('')}${count>limit ? `<small>+${count-limit} أخرى</small>` : ''}</span>`}
    </button>`
  }

  function monthGrid(m, mini) {
    const first = m+'-01'
    const offset = asDate(first).getDay()
    const n = new Date(Number(m.slice(0,4)), Number(m.slice(5)), 0).getDate()
    const slots = mini ? 42 : Math.ceil((offset+n)/7)*7
    const visible = Array.from({length:slots},(_,i) => i-offset+1)
    const weekdayNames = weekdays.map((day,i) => `<span class="cal-week">${mini ? 'حنثرخجس'[i] : day}</span>`).join('')
    const grid = `<div class="date-grid" style="--rows:${slots/7}">${weekdayNames}
      ${visible.map(day => day < 1 || day > n ? '<span class="off-day"></span>' : cell(m+'-'+pad(day),mini)).join('')}</div>`
    if (!mini) return grid
    const [emoji] = seasonAt(Number(m.slice(-2)),city.latitude)
    const highlights = [...days.values()].filter(d => d.key.startsWith(m)).flatMap(d => d.entries)
      .filter(ev => ['season','festival','eclipse','phase'].includes(ev.type))
    const featured = highlights.filter(ev=>ev.type !== 'phase')
    if (!featured.length && highlights.length) featured.push(highlights.find(i=>i.title==='البدر') || highlights[0])
    return `<section class="mini-calendar">
      <button type="button" class="mini-title" data-cal="month" data-month="${m}">${discover ? emoji+' ' : ''}${monthName(m)} ${icon('arrow-up-left')}</button>
      ${grid}${discover ? `<div class="mini-features">${featured.map(ev =>
        `<button type="button" data-cal="date" data-day="${ev.key}">${ev.emoji} ${ev.title} · ${Number(ev.key.slice(-2))}</button>`).join('')}</div>` : ''}
    </section>`
  }

  function draw() {
    indexDays()
    const year = month.slice(0,4)
    const title = yearly ? year : monthName(month)+' '+year
    const [emoji,name] = seasonAt(Number(month.slice(-2)),city.latitude)
    const first = days.values().next().value.hijri
    const last = [...days.values()].at(-1).hijri
    const span = hijri ? ` · ${first.month} ${first.year} – ${last.month} ${last.year} هـ` : ''
    const active = document.activeElement
    const focus = dialog.contains(active) && active.dataset.cal
    const day = active?.dataset.day
    const scroll = dialog.querySelector('.al-body')?.scrollTop || 0
    dialog.innerHTML = `<header class="al-head">
      <div class="al-title"><h2>${title}</h2><p>${e(city.name)}${state.calendarTasks ? ' · المهام' : ''}${span}</p></div>
      <div class="al-nav">
        <button data-cal="prev" aria-label="السابق">${icon('chevron-right')}</button>
        <button data-cal="today">اليوم</button>
        <button data-cal="next" aria-label="التالي">${icon('chevron-left')}</button>
      </div>
      <button type="button" class="icon-button" data-cal="close" aria-label="إغلاق التقويم">${icon('x')}</button>
    </header>
    <div class="al-options">
      <div class="al-mode"><button data-cal="monthly" aria-pressed="${!yearly}">الشهر</button><button data-cal="yearly" aria-pressed="${yearly}">السنة</button></div>
      <button type="button" class="al-toggle" data-cal="hijri" role="switch" aria-checked="${hijri}"><i></i>هجري</button>
      <button type="button" class="al-toggle" data-cal="discover" aria-pressed="${discover}">✨ اكتشف</button>
    </div>
    ${discover ? `<div class="discovery-bar">${yearly ? '' : `<button data-cal="season">${emoji} ${name}</button>`}<span>${stationStatus()}</span></div>` : ''}
    <div class="al-body ${yearly ? 'year-grid' : 'full-month'}">${yearly
      ? Array.from({length:12}, (_,i)=>monthGrid(year+'-'+pad(i+1),true)).join('') : monthGrid(month,false)}</div>`
    dialog.querySelector('.al-body').scrollTop = scroll
    if (focus) dialog.querySelector(`[data-cal="${focus}"]${day ? '[data-day="'+day+'"]' : ''}`)?.focus({preventScroll:true})
    if (details.open && detailsDay && days.has(detailsDay)) showDay(detailsDay)
  }

  const closer = `<button class="icon-button" data-cal="back" aria-label="إغلاق التفاصيل">${icon('x')}</button>`
  function showDay(key) {
    detailsDay = key
    const { hijri:h, entries } = getDay(key)
    const moon = dayMoon(key,city.timeZone)
    const includeHijri = hijri || entries.some(ev=>ev.type === 'festival')
    details.innerHTML = `<div class="detail-heading"><div><h2 id="details-title">${longDate(key)}</h2>
      <p>${includeHijri ? `${h.day} ${h.month} ${h.year} هـ · ` : ''}${e(city.name)}</p></div>${closer}</div>
      <div class="phase-preview"><canvas width="200" height="200"></canvas><div><strong>${moon.name}</strong>
        <p>إضاءة القمر <bdi dir="ltr">${moon.percent}%</bdi> · ${key === today ? 'الآن' : 'الساعة 8 مساءً'}</p></div></div>
      ${entries.map((ev,index) => `<article class="al-event" style="--tone:${ev.color || colors[ev.type]}">
        <div><h3>${ev.emoji || icon(ev.type === 'task' ? 'list-todo' : ev.type === 'goal' ? 'target' : 'bell')} ${e(ev.title)}</h3>
        ${ev.instant ? `<strong>${state.formatTime(ev.instant)}</strong>` : ''}
        <p>${e(ev.description)}</p></div>
        ${ev.item ? `<button class="text-button" data-cal="edit" data-index="${index}">تحرير</button>` : ''}
      </article>`).join('')}
      ${station && entries.some(i=>i.type==='station') ? `<small>بيانات المدار من ${e(station.source)} · السحب من Open-Meteo. الرؤية تقديرية وتتأثر بالعوائق والطقس.</small>` : ''}
      ${yearly ? `<button class="text-button" data-cal="month" data-month="${key.slice(0,7)}">عرض شهر ${monthName(key.slice(0,7))} ${icon('arrow-up-left')}</button>` : ''}`
    void drawMoon(details.querySelector('canvas'), moon, city.latitude)
    if (!details.open) details.showModal()
  }

  function loadStation() {
    waiting = true
    stationForecast(city).then(result => {
      if (current?.close !== close) return
      waiting = false
      station = result
      if (discover) draw()
    })
  }

  function click(event) {
    const button = event.target.closest('[data-cal]')
    if (!button) return
    const { cal, day, index } = button.dataset
    if (cal === 'close') return close()
    if (cal === 'back') return details.close()
    if (cal === 'date') {
      showDay(day)
      const index = event.target.closest('[data-ribbon]')?.dataset.ribbon
      if (index) details.querySelectorAll('.al-event')[index]?.scrollIntoView({block:'nearest'})
      return
    }
    if (cal === 'edit') {
      const item = getDay(detailsDay).entries[index]?.item
      close()
      if (item) onEdit(item)
      return
    }
    if (cal === 'season') {
      detailsDay = null
      const [emoji,name] = seasonAt(Number(month.slice(-2)), city.latitude)
      const seasons = discoveryEvents(Number(month.slice(0,4)),city).filter(ev=>ev.type==='season')
      details.innerHTML = `<div class="detail-heading"><h2 id="details-title">${emoji} ${name} · ${monthName(month)}</h2>${closer}</div>
        <p>مواسم السنة الفلكية في ${e(city.name)} حسب توقيت المدينة.</p>
        ${seasons.map(ev=>`<article class="al-event" style="--tone:${colors.season}"><div><h3>${ev.emoji} ${ev.title}</h3><strong>${shortDate(ev.key)} · ${state.formatTime(ev.instant)}</strong><p>${ev.description}</p></div></article>`).join('')}`
      details.showModal()
      return
    }
    if (cal === 'retry') { stationCache = null; loadStation() }
    if (cal === 'prev' || cal === 'next') {
      const date = asDate(month+'-01')
      date.setMonth(date.getMonth() + (yearly ? 12 : 1) * (cal === 'prev' ? -1 : 1))
      if (date.getFullYear() < 1938 || date.getFullYear() > 2076) return
      month = dateKey(date).slice(0,7)
    }
    if (cal === 'today') { month = today.slice(0,7); yearly = false }
    if (cal === 'month') { details.close(); month = button.dataset.month; yearly = false }
    if (cal === 'yearly' || cal === 'monthly') yearly = cal === 'yearly'
    if (cal === 'hijri') {
      hijri = !hijri
      localStorage.setItem('mo3en.showHijri', JSON.stringify(hijri))
    }
    if (cal === 'discover') {
      discover = !discover
      localStorage.setItem('mo3en.discover', JSON.stringify(discover))
      if (discover && !station && !waiting) loadStation()
    }
    draw()
    if (!['hijri','discover','retry'].includes(cal)) dialog.querySelector('.al-body').scrollTop = 0
  }
  current = { close, refresh() {
    const changedZone = city.timeZone !== state.timeZone
    city.timeZone = state.timeZone
    const date = dateKey(new Date(), city.timeZone)
    if (date !== today && month === today.slice(0,7)) {
      month = date.slice(0,7)
      if (onlyMoon) detailsDay = date
    }
    today = date
    if (changedZone) {
      station = null
      if (discover && !onlyMoon) loadStation()
    }
    draw()
  } }
  dialog.addEventListener('click',click)
  details.addEventListener('click',click)
  dialog.addEventListener('close',close)
  details.addEventListener('close',()=>{ if (onlyMoon) close() })
  if (discover && !onlyMoon) loadStation()
  draw()
  if (onlyMoon) showDay(today)
  else dialog.showModal()
}
