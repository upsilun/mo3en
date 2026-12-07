import test from 'node:test'
import assert from 'node:assert/strict'
import { adjacentOccurrence, countdown, dateKey, fromHijri, repeatCount, toHijri } from '../src/dates.js'
import { clockPhase, nextPrayer, prayerTimes } from '../src/sky.js'
import { pendingAlerts } from '../src/alerts.js'
import { activeTaskRows, taskAlertOn, taskCompleted, taskDeadline, taskOnCalendar, taskRows } from '../src/tasks.js'
import { reminderLabel, reminderOccurs, reminderPageSize, reminderRows } from '../src/reminders.js'

test('أم القرى يعود إلى نفس التاريخ الميلادي ويرفض الأيام غير الموجودة', () => {
  for (const date of ['2024-02-29', '2026-12-04', '2030-01-01']) {
    assert.equal(fromHijri(...toHijri(date).split('-').map(Number)), date)
  }
  assert.equal(fromHijri(1448, 6, 31), null)
})

test('يعرض آخر تذكير فائت ويبرز كل تذكيرات أقرب يوم', () => {
  const entry = (id, start, time, type = '') => ({ id, start, time, type })
  const records = [
    entry('later', '2026-12-04', '15:00', 'اختبار'),
    entry('next-day', '2026-12-05', ''),
    entry('old', '2026-12-01', '15:00'),
    entry('recent', '2026-12-04', '08:30'),
    entry('next', '2026-12-04', '10:00'),
    entry('yesterday', '2026-12-03', ''),
    entry('all-day', '2026-12-04', '')
  ]
  const now = new Date('2026-12-04T09:00:00+03:00')
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: true } }
  const { past, upcoming, remaining } = reminderRows(records, state, now)
  assert.deepEqual(past.map(row => row.item.id), ['recent'])
  assert.equal(remaining, 2)
  assert.deepEqual(upcoming.map(({ item, emphasis }) => [item.id, emphasis]), [
    ['next', 'next'], ['later', 'next'], ['all-day', 'next'], ['next-day', undefined]
  ])
})

test('يعرض التذكيرات الفائتة على دفعات من خمسة بدءًا من الأحدث', () => {
  const records = Array.from({ length: 8 }, (_, index) => ({
    id: index + 1, start: `2026-11-0${index + 1}`, time: ''
  }))
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: false } }
  const now = new Date('2026-12-04T09:00:00+03:00')
  const first = reminderRows(records, state, now)
  assert.deepEqual(first.past.map(row => row.item.id), [8])
  assert.equal(first.remaining, 7)
  const second = reminderRows(records, { ...state, pastLimit: 1 + reminderPageSize }, now)
  assert.deepEqual(second.past.map(row => row.item.id), [3, 4, 5, 6, 7, 8])
  assert.equal(second.remaining, 2)
  const last = reminderRows(records, { ...state, pastLimit: 1 + 2 * reminderPageSize }, now)
  assert.deepEqual(last.past.map(row => row.item.id), [1, 2, 3, 4, 5, 6, 7, 8])
  assert.equal(last.remaining, 0)
})

test('ترجيح النوع يعمل عند تساوي الموعد، وتُحسب حالة الفوات من الوقت الفعلي', () => {
  const reminders = [
    { id: 'meeting', start: '2026-12-04', time: '10:00', type: 'اجتماع' },
    { id: 'test', start: '2026-12-04', time: '10:00', type: 'اختبار' },
    { id: 'earlier', start: '2026-12-04', time: '09:59' }
  ]
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: true } }
  const now = new Date('2026-12-04T09:58:59+03:00')
  const { upcoming: rows } = reminderRows(reminders, state, now)
  assert.deepEqual(rows.map(row => row.item.id), ['earlier', 'test', 'meeting'])
  assert.equal(reminderLabel(rows[0].occurrence, rows[0].due, '2026-12-04', now), 'اليوم')
  assert.equal(reminderRows(reminders, state, Number(now) + 1000).upcoming[0].status, 'open')
  assert.equal(reminderRows(reminders, state, Number(now) + 2000).past[0].status, 'late')
})

test('العد يستثني اليوم الحالي، ويضيف الساعات للتذكير الذي له وقت فقط', () => {
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: false } }
  const reminders = [
    { id: 'all-day', start: '2026-12-07', time: '' },
    { id: 'timed', start: '2026-12-07', time: '21:00' }
  ]
  const now = new Date('2026-12-05T04:48:15+03:00')
  const { upcoming: rows } = reminderRows(reminders, state, now)
  assert.deepEqual(rows.map(row => row.item.id), ['timed', 'all-day'])
  assert.deepEqual(rows.map(row => reminderLabel(row.occurrence, row.due, '2026-12-05', now, Boolean(row.item.time))), ['باقي يوم و16 ساعة', 'باقي يوم'])
  const tomorrow = new Date('2026-12-06T04:48:15+03:00')
  assert.deepEqual(rows.map(row => reminderLabel(row.occurrence, row.due, '2026-12-06', tomorrow, Boolean(row.item.time))), ['غدًا', 'غدًا'])
  const end = new Date('2026-12-07T23:59:59.999+03:00')
  assert.equal(rows[1].due, Number(end))
  assert.equal(reminderLabel(rows[1].occurrence, rows[1].due, '2026-12-07', end), 'اليوم')
  assert.equal(reminderRows(reminders, state, end).upcoming.find(row => row.item.id === 'all-day').status, 'open')
  assert.equal(reminderRows(reminders, state, Number(end) + 1).past.find(row => row.item.id === 'all-day').status, 'late')
})

test('التكرار الشهري في يوم ٣١ ينتهي عند آخر يوم في الشهر الأقصر', () => {
  const task = { start: '2026-01-31', end: '2026-03-31', repeat: 'monthly' }
  assert.equal(adjacentOccurrence(task, '2026-02-01', 1), '2026-02-28')
  assert.equal(adjacentOccurrence(task, '2026-04-01', -1), '2026-03-31')
  assert.equal(adjacentOccurrence(task, '2026-04-01', 1), null)
})

test('مهمة النطاق تظهر على كل أيام الفترة وترتبط حالة إنجازها بموعد واحد', () => {
  const task = { start: '2026-12-01', end: '2026-12-05', repeat: 'once' }
  assert.equal(taskDeadline(task), '2026-12-05')
  assert.equal(taskOnCalendar(task, '2026-12-03'), true)
  assert.equal(taskOnCalendar(task, '2026-12-06'), false)
  assert.equal(taskAlertOn(task, '2026-12-03'), false)
  assert.equal(taskAlertOn(task, '2026-12-05'), true)
  assert.equal(countdown(2 * 86_400_000 + 36_000_000), 'يومان و10 ساعات')
})

test('المهمة المتكررة تختفي بعد إنهائها، وإعادة فتحها تتم يدويًا حتى مع بيانات الإنجاز القديمة', () => {
  const task = (id, start, end, repeat, completed = {}) => ({ id, title: id, kind: 'tasks', start, end, repeat, completed })
  const tasks = [
    task('range', '2026-12-01', '2026-12-07', 'weekly'),
    task('daily', '2026-12-01', '', 'daily'),
    task('monthly', '2026-11-05', '', 'monthly', { task: true }),
    task('single-finished', '2026-12-05', '2026-12-05', 'once', { '2026-12-05': true }),
    task('not-started', '2026-12-06', '2026-12-08', 'once')
  ]
  assert.deepEqual(activeTaskRows(tasks, '2026-12-05').map(row => row.item.id), ['daily', 'range'])
  tasks[0].completed.task = true
  tasks[1].completed['2026-12-05'] = true
  assert.deepEqual(activeTaskRows(tasks, '2026-12-06').map(row => row.item.id), ['not-started'])
  assert.equal(taskAlertOn(tasks[1], '2026-12-06'), false)
  assert.equal(taskRows([tasks[0]], '2026-12-05', '2026-12-06')[0].status, 'done')
  tasks[1].completed.task = false
  assert.equal(taskCompleted(tasks[1]), false)
  assert.equal(taskAlertOn(tasks[1], '2026-12-06'), true)
  assert.deepEqual(activeTaskRows(tasks, '2026-12-06').map(row => row.item.id), ['daily', 'not-started'])
})

test('الموعد يبقى مفتوحًا حتى نهاية آخر يوم في النطاق حتى بعد مرور تنبيه أسبوعي', () => {
  const weekly = { kind: 'tasks', start: '2026-12-06', end: '2026-12-12', repeat: 'weekly' }
  const [row] = taskRows([weekly], '', '2026-12-08')
  assert.equal(row.status, 'open')
  assert.equal(row.deadline, '2026-12-12')
  assert.equal(taskAlertOn(weekly, '2026-12-06'), true)
  assert.equal(taskAlertOn(weekly, '2026-12-08'), false)
  assert.equal(taskOnCalendar(weekly, '2026-12-08'), true)
  const statusAt = time => taskRows([weekly], '', dateKey(new Date(time), 'Asia/Riyadh'))[0].status
  assert.equal(statusAt('2026-12-12T23:59:59+03:00'), 'open')
  assert.equal(statusAt('2026-12-13T00:00:00+03:00'), 'late')
  assert.equal(taskRows([{ ...weekly, end: '' }], '', '2027-01-01')[0].status, 'open')
})

test('حدود تنبيهات المهمة لا تقصر نطاقها، وتشتق نهاية الفترات القديمة بلا تاريخ نهاية', () => {
  const legacyWeek = { start: '2026-12-07', end: '', mode: 'week', repeat: 'daily', repeatEnd: '2026-12-09' }
  assert.equal(taskDeadline(legacyWeek), '2026-12-12')
  assert.equal(taskAlertOn(legacyWeek, '2026-12-09'), true)
  assert.equal(taskAlertOn(legacyWeek, '2026-12-10'), false)
  assert.equal(taskRows([legacyWeek], '', '2026-12-10')[0].status, 'open')
  assert.equal(taskDeadline({ ...legacyWeek, mode: 'month' }), '2026-12-31')
  assert.equal(taskDeadline({ ...legacyWeek, mode: 'day' }), '2026-12-09')
})

test('تتبدل صورة الساعة مع الصلاة والشروق ويشترك الفجر والمغرب في الصورة', () => {
  const times = prayerTimes({
    date: { hijri: { month: { number: 6 } } }, meta: { timezone: 'Asia/Riyadh' },
    timings: { Fajr: '05:04', Sunrise: '06:23', Dhuhr: '12:06', Asr: '15:20', Maghrib: '18:00', Isha: '19:30' }
  }, '2026-02-22')
  assert.deepEqual(['05:30', '07:00', '12:25', '15:30', '18:10', '20:00'].map(time =>
    clockPhase(new Date(`2026-02-22T${time}:00+03:00`), times)),
  ['dawn', 'morning', 'noon', 'afternoon', 'dawn', 'night'])
})

test('التكرار الأسبوعي يراعي حدود النطاق ويحافظ على يوم البداية', () => {
  const task = { start: '2026-12-04', end: '2026-12-18', repeat: 'weekly' }
  assert.equal(adjacentOccurrence(task, '2026-12-07', 1), '2026-12-11')
  assert.equal(adjacentOccurrence(task, '2026-12-07', -1), '2026-12-04')
  assert.equal(taskAlertOn(task, '2026-12-25'), false)
})

test('يشترك التذكير والمهمة في أيام الأسبوع وحدود التكرار', () => {
  const series = { id: 'weekly', start: '2026-12-01', repeat: 'weekly', repeatDays: [1, 4], repeatStart: '2026-12-04', repeatEnd: '2026-12-14', time: '10:00' }
  assert.equal(reminderOccurs(series, '2026-12-03'), false)
  assert.equal(taskAlertOn(series, '2026-12-07'), true)
  assert.equal(reminderOccurs(series, '2026-12-10'), true)
  assert.equal(taskAlertOn(series, '2026-12-14'), true)
  assert.equal(adjacentOccurrence(series, '2026-12-15', 1), null)
  assert.equal(repeatCount(series, '2026-12-31'), 3)
  const now = new Date('2026-12-10T10:01:00+03:00')
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: false } }
  const result = reminderRows([series], state, now)
  assert.deepEqual(result.past.map(row => row.occurrence), ['2026-12-10'])
  assert.deepEqual(result.upcoming.map(row => row.occurrence), ['2026-12-14'])
  assert.equal(result.remaining, 1)
  assert.deepEqual(pendingAlerts([series], new Date('2026-12-09T09:30:00+03:00'), state.timeZone, {}).map(alert => alert.id), ['weekly:2026-12-10:tomorrow'])
})

test('يوم الشهر المختار ينخفض إلى آخر يوم في فبراير وتحترم المواعيد حدودها', () => {
  const series = { start: '2027-01-12', repeat: 'monthly', repeatDate: 31, repeatStart: '2027-02-01', repeatEnd: '2027-04-29' }
  assert.equal(adjacentOccurrence(series, '2027-01-31', 1), '2027-02-28')
  assert.equal(reminderOccurs(series, '2027-03-31'), true)
  assert.equal(reminderOccurs(series, '2027-04-30'), false)
  assert.equal(repeatCount(series, '2027-05-01'), 2)
})

test('تبقى الإقامة للصلاة نفسها من الأذان حتى حلول موعد الإقامة', () => {
  const times = prayerTimes({
    date: { hijri: { month: { number: 6 } } }, meta: { timezone: 'Asia/Riyadh' },
    timings: { Fajr: '05:04', Sunrise: '06:23', Dhuhr: '12:06', Asr: '15:20', Maghrib: '18:00', Isha: '19:30' }
  }, '2026-02-22')
  const active = time => {
    const { prayer, event } = nextPrayer(new Date(`2026-02-22T${time}+03:00`), times)
    return [prayer.name, event]
  }
  assert.deepEqual(active('05:03:00'), ['الفجر', 'adhan'])
  assert.deepEqual(active('05:04:00'), ['الفجر', 'iqama'])
  assert.deepEqual(active('05:14:00'), ['الفجر', 'iqama'])
  assert.deepEqual(active('05:14:01'), ['الظهر', 'adhan'])
})

test('تنبيهات اليوم والغد تلقائية حسب توقيت المدينة وتحترم إنجاز المهمة', () => {
  const items = [
    { id: 'early', kind: 'reminders', start: '2026-02-22', time: '07:00' },
    { id: 'tomorrow', kind: 'reminders', start: '2026-02-23', time: '08:00' },
    { id: 'daily', kind: 'tasks', start: '2026-02-22', repeat: 'daily', completed: { '2026-02-22': true } },
    { id: 'open-task', kind: 'tasks', start: '2026-02-23', repeat: 'daily', completed: {} }
  ]
  const zone = 'Asia/Riyadh'
  const alerts = time => pendingAlerts(items, new Date(`2026-02-22T${time}:00+03:00`), zone, { alerts: false }).map(row => row.id)
  assert.deepEqual(alerts('06:59'), [])
  assert.deepEqual(alerts('07:00'), ['early:2026-02-22:today'])
  assert.deepEqual(alerts('09:00'), ['early:2026-02-22:today', 'tomorrow:2026-02-23:tomorrow', 'open-task:2026-02-23:tomorrow'])
})

test('مواقيت رمضان والفارق بين الأذان والإقامة تُحسب بتوقيت موقع الصلاة', () => {
  const times = prayerTimes({
    date: { hijri: { month: { number: 9 } } },
    meta: { timezone: 'Asia/Riyadh' },
    timings: { Fajr: '05:04', Dhuhr: '12:06', Asr: '15:20', Maghrib: '18:00', Isha: '19:30' }
  }, '2026-02-22')
  assert.deepEqual(times.map(prayer => (prayer.iqama - prayer.adhan) / 60_000), [10, 20, 20, 10, 20])
  assert.equal(times[4].adhan.toISOString(), '2026-02-22T17:00:00.000Z')
})
