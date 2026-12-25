import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moonInfo, skyYear, seasonAt, hijriInfo, stationEvents } from '../src/celestial.js'
import { predictPasses } from '../src/station.js'
import { DAY, dateKey, fromHijri } from '../src/dates.js'
import { visibleInCategory } from '../src/categories.js'
import orbit from '../api/orbit.js'
import comets from '../api/comets.js'
import { cometEvents } from '../src/sky-events.js'

const city = { name:'الرياض', latitude:24.71, longitude:46.67, timeZone:'Asia/Riyadh' }

test('Calendar uses Umm al-Qura days and limits observances to the exact date', () => {
  assert.equal(hijriInfo('2027-02-08').festival[1], 'أول رمضان')
  for (const [m, d, name] of [[10,1,'عيد الفطر'],[12,8,'يوم التروية'],[12,9,'يوم عرفة'],[12,10,'عيد الأضحى']]) {
    const h = hijriInfo(fromHijri(1448,m,d))
    assert.equal(h.festival[1], name)
    assert.equal(h.day, d)
  }
  assert.equal(hijriInfo(fromHijri(1448,9,2)).festival, undefined)
})

test('Local events include both equinoxes, both solstices and the visible 2027 solar eclipse', () => {
  const events = skyYear(2027, city)
  for (const event of events) {
    assert.ok(event.key.startsWith('2027-'))
    if (event.instant) assert.equal(event.key, dateKey(event.instant, city.timeZone))
  }
  assert.equal(events.filter(e => e.type === 'season').length, 4)
  assert.ok(events.some(e => e.key === '2027-08-02' && e.title.startsWith('كسوف')))
  assert.equal(seasonAt(12,24)[1], 'الشتاء')
  assert.equal(seasonAt(12,-24)[1], 'الصيف')
  assert.equal(seasonAt(2,24)[1], 'الشتاء')
  assert.ok(!events.some(e=>e.type==='phase'))
  assert.ok(events.some(e=>e.title.startsWith('اقتران')))
  assert.ok(events.some(e=>e.title==='تقابل المريخ'))
  assert.ok(events.some(e=>e.title.includes('البرشاويات')))
  const full = events.find(e => e.type==='supermoon')
  assert.ok(moonInfo(full.instant).fraction > .99)
  assert.ok(moonInfo(new Date('2027-08-02T10:00:00Z')).fraction < .01)
})

test('Comet feed parses column names, converts to local day and handles outages', async t => {
  const fake = t.mock.method(globalThis,'fetch',async()=>Response.json({count:'1',fields:['dist','jd','des'],data:[['0.2',2451545,'Example']]}))
  assert.equal((await comets.fetch({method:'GET',url:'/?year=1'})).status,400)
  const req={method:'GET',url:'/?year=2000'}
  const rows=await (await comets.fetch(req)).json()
  assert.equal(cometEvents(rows,city)[0].key,'2000-01-01')
  assert.equal(fake.mock.callCount(),1)
  fake.mock.mockImplementation(async()=>{throw Error('offline')})
  assert.equal((await comets.fetch(req)).status,503)
})

const tle = ["1 25544U 98067A   26358.47757750  .00005115  00000+0  97603-4 0  9996","2 25544  51.6329  78.2510 0006706 162.4517 197.6705 15.49976263601257"]
const now = new Date('2026-12-25T00:00:00Z')
test('Pass prediction uses local sky conditions and orbital freshness', () => {
  const point = { ...city, latitude:52, longitude:46.7 }
  const predictions = predictPasses(tle,point,now)
  assert.ok(predictions.end <= +now + 5*DAY)
  assert.ok(predictions.passes.some(p => !p.quality))
  assert.ok(predictions.passes.some(p => p.quality > 0))
  const clouds = {}
  for (const p of predictions.passes) {
    assert.equal(p.key, dateKey(new Date(p.peak),point.timeZone))
    assert.ok(p.start <= p.peak && p.peak <= p.end)
    assert.ok(p.elevation >= 10)
    clouds[Math.round(p.peak / 3600000)*3600] = 95
  }
  const overcast = predictPasses(tle,point,now,clouds)
  assert.ok(overcast.passes.every(p => p.quality <= 1))
  assert.deepEqual(stationEvents(overcast,point,String,now),[])
  const visible=stationEvents(predictions,point,String,now)
  assert.ok(visible.length>0)
  assert.ok(!visible.some(event=>/غير مرئية|رؤية ضعيفة/.test(event.description)))
  assert.deepEqual(stationEvents(predictions,point,String,predictions.end),[])
  assert.throws(() => predictPasses(tle,city,new Date(+now + 8*DAY)), /Outdated/)
  assert.throws(() => predictPasses([],city,now), /Missing/)
})

test('Orbit handler limits requests to GET and falls back when the primary feed is invalid', async t => {
  const mock = t.mock.method(globalThis,'fetch', async () => new Response('invalid'))
  assert.equal((await orbit.fetch({method:'POST'})).status,405)
  assert.equal(mock.mock.callCount(), 0)
  assert.equal((await orbit.fetch({method:'GET'})).status,503)
  t.mock.method(Date,'now',()=>+now)
  mock.mock.mockImplementation(async url => new Response(url.includes('celestrak') ? 'bad data' : tle.join('\n')))
  const result = await orbit.fetch({method:'GET'})
  assert.equal(result.status,200)
  assert.deepEqual((await result.json()).lines,tle)
})

test('Hidden categories are independent per section and can be selected directly', () => {
  const state = {tab:'reminders', categoryIds:[], excluded:{ reminders:['a'], notes:['b'] }}
  const item = {kind:'reminders', category:'a'}
  assert.equal(visibleInCategory(state,item),false)
  assert.equal(visibleInCategory(state,{kind:'tasks',category:'a'}),true)
  assert.equal(visibleInCategory(state,{kind:'tasks',category:''}),true)
  state.categoryIds = ['a','b']
  assert.equal(visibleInCategory(state,item),true)
  state.tab = 'notes'
  assert.equal(visibleInCategory(state,{category:'b'}),true)
  assert.equal(visibleInCategory(state,item),false)
  state.categoryIds = []
  assert.equal(visibleInCategory(state,{category:'b'}),false)
})
