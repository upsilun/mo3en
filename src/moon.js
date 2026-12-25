import mapUrl from './lunar-map.jpg'
import { moonInfo } from './celestial.js'
import { Body, Libration, Observer } from 'astronomy-engine'
import { horizontal } from './sky-events.js'

const left = Math.random()<.5
const inset = 11 + Math.random()*3
const rad = Math.PI/180
export function lunarPosition(date,city) {
  const observer = new Observer(city.latitude,city.longitude,0)
  const moon=horizontal(Body.Moon,date,observer)
  const sun=horizontal(Body.Sun,date,observer)
  const {dist_km,elon,elat}=Libration(date)
  const delta=(sun.azimuth-moon.azimuth)*rad
  const h=moon.altitude*rad, s=sun.altitude*rad
  // Project the direction to the Sun onto the local tangent plane.
  const tilt=Math.atan2(Math.sin(h)*Math.cos(s)*Math.cos(delta)-Math.cos(h)*Math.sin(s), Math.cos(s)*Math.sin(delta))
  return {...moon, distance: Math.round(dist_km), tilt, elon, elat}
}

let texture
async function lunarTexture() {
  const img = new Image()
  img.src = mapUrl
  await img.decode()
  const surface = document.createElement('canvas')
  surface.width = 1024
  surface.height = 512
  const ctx = surface.getContext('2d')
  ctx.drawImage(img, 0, 0, 1024, 512)
  return ctx.getImageData(0, 0, 1024, 512).data
}

// Project the LRO map onto a sphere. The terminator follows the instantaneous
// Sun-Moon-Earth phase angle rather than snapping to an eight-frame sprite.
export async function drawMoon(canvas, moon, latitude, position) {
  const token = canvas.dataset.phase = String(moon.angle)
  texture ??= lunarTexture().catch(() => null)
  const map = await texture
  if (canvas.dataset.phase !== token) return
  const size = canvas.width
  const ctx = canvas.getContext('2d')
  const pixels = ctx.createImageData(size, size)
  const sunZ = moon.fraction * 2 - 1
  const tilt = position?.tilt ?? (moon.angle > 180 ? Math.PI : 0)
  const limb = Math.sqrt(Math.max(0, 1 - sunZ * sunZ))
  const sunX = Math.cos(tilt)*limb, sunY = Math.sin(tilt)*limb
  const hemisphere = !position && latitude < 0 ? -1 : 1
  for (let row = 0; row < size; row++) {
    const y = hemisphere * ((row + .5) / size * 2 - 1)
    const v = Math.max(0,Math.min(511,Math.floor(512 * (.5 + Math.asin(y) / Math.PI - (position?.elat||0)/180))))
    for (let col = 0; col < size; col++) {
      const x = hemisphere * ((col + .5) / size * 2 - 1)
      if (x*x + y*y >= 1) continue
      const z = Math.sqrt(1 - x*x - y*y)
      const u = Math.floor(1024 * (.5 + Math.atan2(x, z) / (Math.PI * 2) + (position?.elon||0)/360))
      const index = (row * size + col) * 4
      const albedo = map ? map[(1024*v + u)*4] : 192
      const incidence = x * sunX + y * sunY + z * sunZ
      const light = Math.pow(Math.max(0,incidence), .24)
      const intensity = albedo * 1.09 * light
      pixels.data[index] = 9 + intensity
      pixels.data[index+1] = 16 + intensity * .97
      pixels.data[index+2] = 31 + intensity * .89
      pixels.data[index+3] = incidence > 0 ? 255 : 90
    }
  }
  ctx.putImageData(pixels, 0, 0)
  canvas.style.setProperty('--light', moon.fraction)
}

export function paintClockMoon(clock, phase, date, city) {
  const button = clock.querySelector('.sky-moon')
  button.hidden = !['night','dawn'].includes(phase)
  if (button.hidden) return
  const key = [Math.floor(+date/300000),city.latitude,city.longitude].join(',')
  if (button.dataset.key === key) return
  button.dataset.key = key
  const moon = moonInfo(date)
  const pos=lunarPosition(date,city)
  button.style.setProperty('--moon-side',left ? `calc(${100-inset}% - 1px)` : inset+'%')
  button.style.transform=left?'translateX(100%)':''
  button.style.setProperty('--moon-height', (40 - Math.max(0,Math.min(pos.altitude,90))*.34)+'%')
  button.style.opacity=pos.altitude<0?'.62':'1'
  button.title = `${moon.name} · إضاءة ${moon.percent}% · ${pos.altitude<0?'تحت الأفق':pos.direction}`
  button.setAttribute('aria-label', button.title)
  void drawMoon(button.querySelector('canvas'), moon, city.latitude,pos)
}
