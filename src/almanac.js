import { arabicLocale, asDate, dateKey, atTime, gregorian, addDays } from './dates.js'
import { categoryColor, escaped as e, icon } from './ui.js'
import { calendarRecords } from './board.js'
import { reminderOccurs } from './reminders.js'
import { taskCompleted, taskOnCalendar, taskDeadline } from './tasks.js'
import { dayMoon, skyYear, hijriInfo, seasonAt, stationEvents } from './celestial.js'
import { cometEvents } from './sky-events.js'
import { drawMoon, lunarPosition } from './moon.js'
import { readLocal } from './storage.js'

const weekdays = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت']
const pad = n => String(n).padStart(2,'0')
const monthName = month => gregorian(asDate(month+'-01'), { month:'long' })
const dayFormatter = new Intl.DateTimeFormat(arabicLocale, { weekday:'long', day:'numeric', month:'long', year:'numeric' })
const longDate = key => dayFormatter.format(asDate(key))
const shortDate = key => gregorian(asDate(key), { day:'numeric', month:'long' })
const colors = { season:'#56a381', festival:'#b78533', eclipse:'#9270cf', planet:'#7e75bf', comet:'#50a3a3', meteor:'#7689bd', supermoon:'#d29b55', station:'#487fa3', goal:'#c97b68' }
const memory = new Map()
const plannerIcons = { reminder:'bell', task:'list-todo', goal:'target' }
const isPlan = entry => Boolean(plannerIcons[entry.type])
const dateCaption = (title,year,month,day) => `<div><strong>${title}</strong>
  <bdi dir="ltr">${pad(day)}/${pad(month)}/${year}</bdi><small dir="ltr">DD / MM / YYYY</small></div>`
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
  const comets = new Map()
  let pendingFetch
  function loadComets(year) {
    if (comets.has(year) || onlyMoon) return
    clearTimeout(pendingFetch)
    pendingFetch = setTimeout(async () => {
      comets.set(year,[])
      try {
        const res = await fetch('/api/comets?year='+year,{signal:AbortSignal.timeout(8500)})
        if (!res.ok) return
        const rows = await res.json()
        if (current?.close !== close || !Array.isArray(rows) || !rows.length) return
        comets.set(year,cometEvents(rows,city))
        if (discover && Number(month.slice(0,4))===year) draw()
      } catch { /* Offline: all calculated events remain available. */ }
    },320)
  }
  const dialog = document.createElement('dialog')
  const details = document.createElement('dialog')
  dialog.className = 'almanac'
  details.className = 'calendar-details'
  dialog.setAttribute('aria-label','التقويم الموسّع')
  details.setAttribute('aria-labelledby','details-title')
  document.body.append(dialog, details)
  const close = () => {
    if (current?.close !== close) return
    clearTimeout(pendingFetch)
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
    if (onlyMoon) return
    loadComets(year)
    const events = discoveryEvents(year,city)
    const passes = station ? stationEvents(station,city,state.formatTime) : []
    for (const event of [...events,...passes,...(comets.get(year) || [])]) {
      if (days.has(event.key)) getDay(event.key).entries.push(event)
    }
  }

  function ribbon(event,index) {
    const plan=isPlan(event)
    const title=(event.emoji ? event.emoji+' ' : '')+event.title
    return `<span class="ribbon ${plan ? 'plan' : 'occasion'}${event.done ? ' completed' : ''}" data-ribbon="${index}" style="--tone:${event.color || colors[event.type]}" title="${e(title)}">${plan ? icon(plannerIcons[event.type]) : ''}<b>${e(title)}</b></span>`
  }

  function cell(key, mini) {
    const {hijri:h, entries} = getDay(key)
    const count = entries.length
    const plans = entries.filter(isPlan)
    const types = [...new Set(plans.map(i=>i.type))]
    const limit = 3
    const title = longDate(key) + (hijri ? ' · '+h.day+' '+h.month+' '+h.year+' هـ' : '') +
      (count ? ' · '+entries.map(i => i.title).join('، ') : '')
    const label = `<span class="cell-number">${Number(key.slice(-2))}</span>` +
      (hijri ? `<small>${h.day}<span> ${mini ? 'هـ' : h.month}</span></small>` : '')
    const markers = types.map(t=>icon(plannerIcons[t])).join('') || (entries[0]?.type==='planet'?'🔭':entries[0]?.emoji || '')
    return `<button type="button" class="al-day${key < today ? ' elapsed' : ''}${plans.length ? ' planned' : ''}" data-cal="date" data-day="${key}"
      ${key === today ? 'aria-current="date"' : ''} title="${e(title)}" aria-label="${e(title)}">
      <span class="cell-label">${label}</span>
      ${mini ? `<span class="mini-marks">${markers}</span>` :
      `<span class="cell-strips" data-total="${count}">${entries.slice(0,limit).map(ribbon).join('')}<small hidden></small></span>`}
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
    const monthEvents = [...days.values()].filter(d=>d.key.startsWith(m)).flatMap(d=>d.entries)
    const count = new Set(monthEvents.filter(isPlan).map(ev=>ev.item || ev)).size
    const featured = monthEvents.filter(ev=>!isPlan(ev))
    return `<section class="mini-calendar">
      <button type="button" class="mini-title" data-cal="month" data-month="${m}">${discover ? emoji+' ' : ''}${monthName(m)} ${count ? `<small>خطتك · ${count}</small>` : ''} ${icon('arrow-up-left')}</button>
      ${grid}${discover ? `<div class="mini-features">${featured.map(ev =>
        `<button type="button" data-cal="date" data-day="${ev.key}">${ev.emoji} ${e(ev.title)} · ${Number(ev.key.slice(-2))}</button>`).join('')}</div>` : ''}
    </section>`
  }

  // Measure actual available space, including the WebView's zoom and font size.
  const fit = new ResizeObserver(([{target}]) => {
    if (!target.isConnected) return
    const cell=target.querySelector('.al-day')
    const height=cell.clientHeight
    target.classList.toggle('short',height<103)
    target.classList.toggle('tiny',height<64)
    const label=cell.querySelector('.cell-label').offsetHeight
    const room=height-label-(height<103?7:16)
    const capacity=Math.max(0,Math.min(3,Math.floor(room/22)))
    const withBadge=matchMedia('(max-width:760px)').matches ? Math.max(0,Math.floor((room-16)/22)) : capacity
    for(const strip of target.querySelectorAll('.cell-strips')) {
      const count=Number(strip.dataset.total)
      const shown=count>capacity ? Math.min(withBadge,capacity) : count
      strip.querySelectorAll('.ribbon').forEach((el,i)=>{el.hidden=i>=shown})
      const extra=strip.lastElementChild
      extra.hidden=count<=shown
      extra.textContent=count>shown?'+'+(count-shown):''
    }
  })
  dialog.addEventListener('close',()=>fit.disconnect())
  function draw() {
    indexDays()
    const year = month.slice(0,4)
    const title = yearly ? 'سنة '+year : monthName(month)+' '+year
    const [emoji,name] = seasonAt(Number(month.slice(-2)),city.latitude)
    const first = days.values().next().value.hijri
    const last = [...days.values()].at(-1).hijri
    const span = hijri ? ` · ${first.month} ${first.year} – ${last.month} ${last.year} هـ` : ''
    const active = document.activeElement
    const focus = dialog.contains(active) && active.dataset.cal
    const day = active?.dataset.day
    const scroll = dialog.querySelector('.al-body')?.scrollTop || 0
    dialog.innerHTML = `<header class="al-head">
      <div class="al-mode"><button data-cal="monthly" aria-pressed="${!yearly}">الشهر</button><button data-cal="yearly" aria-pressed="${yearly}">السنة</button></div>
      <div class="al-nav">
        <button data-cal="prev" aria-label="${yearly?'السنة السابقة':'الشهر السابق'}">${icon('chevron-right')}</button>
        <div class="al-title" aria-live="polite"><h2>${title}</h2></div>
        <button data-cal="next" aria-label="${yearly?'السنة التالية':'الشهر التالي'}">${icon('chevron-left')}</button>
      </div>
      <div class="al-actions"><button data-cal="today">${icon('calendar-days')} العودة لليوم</button>
      <button type="button" class="icon-button" data-cal="close" aria-label="إغلاق التقويم">${icon('x')}</button></div>
    </header>
    <div class="al-options">
      <div class="al-context">${discover && !yearly ? `<button data-cal="season">${emoji} ${name}</button>` : ''}<span>${e(city.name)}${state.calendarTasks?' · المهام':''}<span class="al-hijri-span">${span}</span></span></div>
      <div class="al-key">${icon('bell')} تذكير ${icon('list-todo')} مهمة ${icon('target')} هدف</div>
      <button type="button" class="al-toggle" data-cal="hijri" role="switch" aria-checked="${hijri}"><i></i>هجري</button>
      <button type="button" class="al-toggle" data-cal="discover" aria-pressed="${discover}">✨ اكتشف</button>
    </div>
    <div class="al-body ${yearly ? 'year-grid' : 'full-month'}">${yearly
      ? Array.from({length:12}, (_,i)=>monthGrid(year+'-'+pad(i+1),true)).join('') : monthGrid(month,false)}</div>`
    fit.disconnect()
    if (!yearly && !onlyMoon) fit.observe(dialog.querySelector('.full-month'))
    dialog.querySelector('.al-body').scrollTop = scroll
    if (focus) dialog.querySelector(`[data-cal="${focus}"]${day ? '[data-day="'+day+'"]' : ''}`)?.focus({preventScroll:true})
    if (details.open && detailsDay && days.has(detailsDay)) showDay(detailsDay)
  }

  const closer = `<button class="icon-button" data-cal="back" aria-label="إغلاق التفاصيل">${icon('x')}</button>`
  function showDay(key) {
    detailsDay = key
    const { hijri:h, entries } = getDay(key)
    const moon = onlyMoon==='moon-info' ? dayMoon(key,city.timeZone) : null
    const pos = moon && lunarPosition(new Date(),city)
    const [year,m,d]=key.split('-')
    details.innerHTML = `<div class="detail-heading"><div><h2 id="details-title">${longDate(key)}</h2>
      <p>${e(city.name)}</p></div>${closer}</div>
      <div class="date-pair">${dateCaption(d.replace(/^0/,'')+' '+monthName(key.slice(0,7))+' '+year,year,m,d)}
      ${dateCaption(h.day+' '+h.month+' '+h.year+' هـ',h.year,h.number,h.day)}</div>
      ${moon ? `<div class="phase-preview"><canvas width="200" height="200"></canvas><div><strong>${moon.name}</strong>
        <p>الإضاءة الآن <bdi dir="ltr">${moon.percent}%</bdi> · ${pos.direction}</p><p>${Math.abs(Math.round(pos.altitude))}° ${pos.altitude<0?'تحت':'فوق'} الأفق · ${pos.distance.toLocaleString('en-US')} كم</p></div></div>` : ''}
      ${entries.map((ev,index) => `<article class="al-event" style="--tone:${ev.color || colors[ev.type]}">
        <div><h3>${ev.emoji || icon(ev.type === 'task' ? 'list-todo' : ev.type === 'goal' ? 'target' : 'bell')} ${e(ev.title)}</h3>
        ${ev.instant ? `<strong>${state.formatTime(ev.instant)}</strong>` : ''}
        <p>${e(ev.description)}</p></div>
        ${ev.item ? `<button class="text-button" data-cal="edit" data-index="${index}">تحرير</button>` : ''}
      </article>`).join('')}
      ${station && entries.some(i=>i.type==='station') ? `<small>بيانات المدار من ${e(station.source)} · السحب من Open-Meteo. الرؤية تقديرية وتتأثر بالعوائق والطقس.</small>` : ''}
      ${yearly ? `<button class="text-button" data-cal="month" data-month="${key.slice(0,7)}">عرض شهر ${monthName(key.slice(0,7))} ${icon('arrow-up-left')}</button>` : ''}`
    if (moon) void drawMoon(details.querySelector('canvas'), moon, city.latitude, pos)
    if (!details.open) details.showModal()
  }

  function loadStation() {
    waiting = true
    stationForecast(city).then(result => {
      if (current?.close !== close) return
      waiting = false
      station = result
      if (discover && result?.passes.some(p=>p.quality>=2)) draw()
    })
  }

  function click(event) {
    const button = event.target.closest('[data-cal]') || event.target.closest('.mini-calendar')?.querySelector('.mini-title')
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
    if (!['hijri','discover'].includes(cal)) dialog.querySelector('.al-body').scrollTop = 0
    if (cal === 'today') {
      const cell = dialog.querySelector('[aria-current="date"]')
      cell?.scrollIntoView({block:'nearest'})
      cell?.focus({preventScroll:true})
    }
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
