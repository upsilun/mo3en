import { AstroTime, Body, Ecliptic, Equator, GeoVector, Horizon, AngleBetween,
  Libration, SearchMoonPhase, SearchRelativeLongitude, SearchMaxElongation } from 'astronomy-engine'
import { DAY, atTime, dateKey } from './dates.js'

const planets = {
  Mercury:['عطارد','🟤'], Venus:['الزهرة','✨'], Mars:['المريخ','🔴'], Jupiter:['المشتري','🟠'], Saturn:['زحل','🪐']
}
const names = Object.keys(planets)
const bearings = ['الشمال','الشمال الشرقي','الشرق','الجنوب الشرقي','الجنوب','الجنوب الغربي','الغرب','الشمال الغربي']
export function horizontal(body, date, observer) {
  const {ra,dec} = Equator(body,date,observer,true,true)
  const {altitude,azimuth} = Horizon(date,observer,ra,dec,'normal')
  return { altitude, azimuth, direction:bearings[Math.round(azimuth/45)%8] }
}

// Detect equal apparent ecliptic longitudes. Ignore the discontinuity opposite
// the target, then refine the crossing and check separation on the sky.
function conjunctions(start, end, visit) {
  const positions = date => names.map(body => Ecliptic(GeoVector(body,date,true)).elon)
  const wrap = x => (x + 540) % 360 - 180
  let previous = positions(start)
  for (let ms = +start + DAY; ms <= +end; ms += DAY) {
    const next = positions(new Date(ms))
    for (let i=0; i<names.length; i++) for (let j=i+1; j<names.length; j++) {
      const left=wrap(previous[i]-previous[j]), right=wrap(next[i]-next[j])
      if (left*right>0 || Math.abs(left-right)>180 || left===0) continue
      const a=names[i], b=names[j]
      let lo=ms-DAY, hi=ms
      for (let step=0; step<12; step++) {
        const mid = new Date((lo+hi)/2)
        const delta = wrap(Ecliptic(GeoVector(a,mid,true)).elon-Ecliptic(GeoVector(b,mid,true)).elon)
        if (delta*left>0) lo=+mid
        else hi=+mid
      }
      const date = new Date(hi)
      const distance = AngleBetween(GeoVector(a,date,true), GeoVector(b,date,true))
      if (distance <= 5) visit(date,a,b,distance)
    }
    previous=next
  }
}

export function specialEvents(year, city, observer, start, end, add) {
  const where = p => `باتجاه ${p.direction}، على ارتفاع ${Math.round(p.altitude)}° عن الأفق.`
  const bestView = (date,bodies) => {
    let best
    for (let minutes=-720; minutes<=720; minutes+=20) {
      const instant = new Date(+date + minutes*60000)
      if (horizontal(Body.Sun,instant,observer).altitude > -6) continue
      const low = bodies.map(body=>horizontal(body,instant,observer)).sort((a,b)=>a.altitude-b.altitude)[0]
      if (low.altitude>=8 && (!best || low.altitude>best.altitude)) best = {instant,...low}
    }
    return best
  }
  conjunctions(start,end,(instant,a,b,distance)=>{
    const view = bestView(instant,[a,b])
    if (!view) return
    add(view.instant,'💫',`اقتران ${planets[a][0]} و${planets[b][0]}`,
      `موعد مقترح لمشاهدتهما من ${city.name} ${where(view)} الفاصل الزاوي عند الاقتران نحو ${distance.toFixed(1)}°. قد يختلف وقت الاقتران الدقيق عن وقت الرصد.`,'planet')
  })
  for (const body of names) {
    const inner = body==='Mercury'||body==='Venus'
    const [name,emoji] = planets[body]
    for (let cursor=start; cursor<end;) {
      const event = inner ? SearchMaxElongation(body,cursor) : null
      const time = inner ? event.time.date : SearchRelativeLongitude(body,0,cursor).date
      if (time>=end) break
      cursor = new Date(+time+10*DAY)
      const view = bestView(time,[body])
      if (!view) continue
      add(view.instant,emoji,inner ? `استطالة ${name} القصوى` : `تقابل ${name}`,
        (inner ? `يبتعد ظاهريًا عن الشمس بنحو ${Math.round(event.elongation)}°. ` : 'تقع الأرض بين الكوكب والشمس تقريبًا، ما يجعله مناسبًا للرصد معظم الليل. ') +
        `وقت مقترح للرصد من ${city.name} ${where(view)}`,'planet')
    }
  }
  // A local evening recommendation, explicitly distinguished from an exact event.
  let previousPlanet
  for (let month=1;month<=12;month++) {
    const candidate=new Date(year,month-1,1+7*((month+year)%4),12)
    candidate.setDate(candidate.getDate()+(12-candidate.getDay())%7)
    const key=dateKey(candidate)
    const dusk=atTime(key,'20:00',city.timeZone)
    const options=[]
    for (let hour=0;hour<=2;hour++) {
      const instant=new Date(+dusk+hour*3600000)
      if (horizontal(Body.Sun,instant,observer).altitude>-9) continue
      for (const body of ['Mars','Saturn','Jupiter','Venus']) {
        const p=horizontal(body,instant,observer)
        if (p.altitude>=18) options.push({ ...p, instant, body })
      }
    }
    if (!options.length) continue
    const score=o=>o.altitude-(o.body===previousPlanet?36:0)
    const view=options.sort((a,b)=>score(b)-score(a))[0]
    previousPlanet=view.body
    const [name,emoji]=planets[view.body]
    add(view.instant,emoji,`ليلة لرصد ${name}`,`اقتراح رصد مسائي في ${city.name}. ابحث عن ${name} ${where(view)} يعتمد وضوحه على صفاء السماء والإنارة المحيطة.`,'planet')
  }
  // Highlight exceptional full moons only, using an explicit distance criterion.
  for (let cursor=start;cursor<end;) {
    const time=SearchMoonPhase(180,cursor,32)?.date
    if (!time || time>=end) break
    const km=Libration(time).dist_km
    if (km<=360000) add(time,'🌕','القمر العملاق',`بدر قريب من الحضيض. المسافة بين مركزي الأرض والقمر نحو ${Math.round(km).toLocaleString('en-US')} كم. نُبرز هنا البدر الأقرب من 360,000 كم.`,'supermoon')
    cursor=new Date(+time+22*DAY)
  }
  return [
    ['04-22','القيثاريات','ثاتشر'],['08-12','البرشاويات','سويفت تتل'],
    ['10-21','الجباريات','هالي'],['11-17','الأسديات','تمبل تتل'],['12-13','التوأميات','']
  ].map(([night,name,comet]) => ({
    key:year+'-'+night, emoji:'🌠', type:'meteor', title:'شهب '+name,
    description:`ليلة مقترحة حول الذروة السنوية التقريبية. ${comet ? 'تمر الأرض بحطام مذنب '+comet+'. ' : ''}اختر مكانًا مظلمًا بعيدًا عن إنارة المدينة. يختلف الموعد والوضوح من سنة لأخرى.`
  }))
}

export function cometEvents(rows, city) {
  return rows.map(({name,jd,au})=>{
    const instant=AstroTime.FromTerrestrialTime(jd-2451545).date
    return {key:dateKey(instant,city.timeZone),instant,emoji:'☄️',type:'comet',title:'اقتراب مذنب '+name,
      description:`اقتراب من الأرض على مسافة تقديرية ${(au*149.598).toFixed(1)} مليون كم بحسب NASA / JPL. لا يعني الاقتراب بالضرورة إمكانية الرؤية بالعين المجرّدة.`}
  })
}
