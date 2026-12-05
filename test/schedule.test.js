import test from 'node:test'
import assert from 'node:assert/strict'
import { adjacentOccurrence, countdown, fromHijri, taskOccurrence, toHijri } from '../src/dates.js'
import { clockPhase, nextPrayer, prayerTimes } from '../src/sky.js'
import { pendingAlerts } from '../src/alerts.js'
import { reminderLabel, reminderRows } from '../src/reminders.js'

test('أم القرى يعود إلى نفس التاريخ الميلادي ويرفض الأيام غير الموجودة', () => {
  for (const date of ['2024-02-29', '2026-12-04', '2030-01-01']) {
    assert.equal(fromHijri(...toHijri(date).split('-').map(Number)), date)
  }
  assert.equal(fromHijri(1448, 6, 31), null)
})

test('يعرض آخر تذكيرين فائتين ثم يبرز أقرب تذكير، مع إبقاء الأرشيف كاملًا', () => {
  const entry = (id, start, time, type = '') => ({ id, start, time, type })
  const records = [
    entry('later', '2026-12-04', '15:00', 'اختبار'),
    entry('old', '2026-12-01', '15:00'),
    entry('recent', '2026-12-04', '08:30'),
    entry('next', '2026-12-04', '10:00'),
    entry('yesterday', '2026-12-03', ''),
    entry('all-day', '2026-12-04', '')
  ]
  const now = new Date('2026-12-04T09:00:00+03:00')
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: true } }
  assert.deepEqual(reminderRows(records, state, now).map(({ item, emphasis }) => [item.id, emphasis]), [
    ['recent', 'recent'], ['yesterday', 'recent'], ['next', 'next'], ['later', undefined], ['all-day', undefined]
  ])
  assert.deepEqual(reminderRows(records, { ...state, archive: true }, now).map(row => row.item.id), ['recent', 'yesterday', 'old'])
})

test('ترجيح النوع يعمل عند تساوي الموعد، وتُحسب حالة الفوات من الوقت الفعلي', () => {
  const reminders = [
    { id: 'meeting', start: '2026-12-04', time: '10:00', type: 'اجتماع' },
    { id: 'test', start: '2026-12-04', time: '10:00', type: 'اختبار' },
    { id: 'earlier', start: '2026-12-04', time: '09:59' }
  ]
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: true } }
  const now = new Date('2026-12-04T09:58:59+03:00')
  const rows = reminderRows(reminders, state, now)
  assert.deepEqual(rows.map(row => row.item.id), ['earlier', 'test', 'meeting'])
  assert.equal(reminderLabel(rows[0].occurrence, rows[0].due, '2026-12-04', now), 'اليوم')
  assert.equal(reminderRows(reminders, state, Number(now) + 1000)[0].status, 'open')
  assert.equal(reminderRows(reminders, state, Number(now) + 2000)[0].status, 'late')
})

test('تذكيرات التاريخ نفسه تعرض نفس عدد الأيام ويبقى التذكير بلا ساعة حتى منتصف الليل', () => {
  const state = { timeZone: 'Asia/Riyadh', preferences: { smart: false } }
  const reminders = [
    { id: 'all-day', start: '2026-12-07', time: '' },
    { id: 'timed', start: '2026-12-07', time: '21:00' }
  ]
  const now = new Date('2026-12-05T04:48:15+03:00')
  const rows = reminderRows(reminders, state, now)
  assert.deepEqual(rows.map(row => row.item.id), ['timed', 'all-day'])
  assert.deepEqual(rows.map(row => reminderLabel(row.occurrence, row.due, '2026-12-05', now)), ['يومان و16 ساعة', 'يومان و19 ساعة'])
  assert.equal(reminderLabel(rows[1].occurrence, rows[1].due, '2026-12-06', now), 'غدًا')
  const end = new Date('2026-12-07T23:59:59.999+03:00')
  assert.equal(rows[1].due, Number(end))
  assert.equal(reminderLabel(rows[1].occurrence, rows[1].due, '2026-12-07', end), 'اليوم')
  assert.equal(reminderRows(reminders, state, end).find(row => row.item.id === 'all-day').status, 'open')
  assert.equal(reminderRows(reminders, state, Number(end) + 1).find(row => row.item.id === 'all-day').status, 'late')
})

test('التكرار الشهري في يوم ٣١ ينتهي عند آخر يوم في الشهر الأقصر', () => {
  const task = { start: '2026-01-31', end: '2026-03-31', repeat: 'monthly' }
  assert.equal(adjacentOccurrence(task, '2026-02-01', 1), '2026-02-28')
  assert.equal(adjacentOccurrence(task, '2026-04-01', -1), '2026-03-31')
  assert.equal(adjacentOccurrence(task, '2026-04-01', 1), null)
})

test('مهمة النطاق تظهر على كل أيام الفترة وترتبط حالة إنجازها بموعد واحد', () => {
  const task = { start: '2026-12-01', end: '2026-12-05', repeat: 'once' }
  assert.equal(taskOccurrence(task, '2026-12-03'), '2026-12-05')
  assert.equal(taskOccurrence(task, '2026-12-06'), null)
  assert.equal(countdown(2 * 86_400_000 + 36_000_000), 'يومان و10 ساعات')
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
  assert.equal(taskOccurrence(task, '2026-12-25'), null)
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
    { id: 'daily', kind: 'tasks', start: '2026-02-22', repeat: 'daily', completed: { '2026-02-22': true } }
  ]
  const zone = 'Asia/Riyadh'
  const alerts = time => pendingAlerts(items, new Date(`2026-02-22T${time}:00+03:00`), zone, { alerts: false }).map(row => row.id)
  assert.deepEqual(alerts('06:59'), [])
  assert.deepEqual(alerts('07:00'), ['early:2026-02-22:today'])
  assert.deepEqual(alerts('09:00'), ['early:2026-02-22:today', 'tomorrow:2026-02-23:tomorrow', 'daily:2026-02-23:tomorrow'])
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
