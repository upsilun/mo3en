import mapUrl from './lunar-map.jpg'
import { moonInfo } from './celestial.js'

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
export async function drawMoon(canvas, moon, latitude) {
  const token = canvas.dataset.phase = String(moon.angle)
  texture ??= lunarTexture().catch(() => null)
  const map = await texture
  if (canvas.dataset.phase !== token) return
  const size = canvas.width
  const ctx = canvas.getContext('2d')
  const pixels = ctx.createImageData(size, size)
  const sunZ = moon.fraction * 2 - 1
  const sunX = (moon.angle > 180 ? -1 : 1) * Math.sqrt(Math.max(0, 1 - sunZ * sunZ))
  const hemisphere = latitude < 0 ? -1 : 1
  for (let row = 0; row < size; row++) {
    const y = hemisphere * ((row + .5) / size * 2 - 1)
    const v = Math.floor(512 * (.5 + Math.asin(y) / Math.PI))
    for (let col = 0; col < size; col++) {
      const x = hemisphere * ((col + .5) / size * 2 - 1)
      if (x*x + y*y >= 1) continue
      const z = Math.sqrt(1 - x*x - y*y)
      const u = Math.floor(1024 * (.5 + Math.atan2(x, z) / (Math.PI * 2)))
      const index = (row * size + col) * 4
      const albedo = map ? map[(1024*v + u)*4] : 192
      const incidence = x * sunX + z * sunZ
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

export function paintClockMoon(clock, phase, date, latitude) {
  const button = clock.querySelector('.sky-moon')
  button.hidden = !['night','dawn'].includes(phase)
  if (button.hidden) return
  const key = Math.floor(+date / 900000) + '-' + latitude
  if (button.dataset.key === key) return
  button.dataset.key = key
  const moon = moonInfo(date)
  button.title = `${moon.name} · إضاءة ${moon.percent}%`
  button.setAttribute('aria-label', button.title)
  void drawMoon(button.querySelector('canvas'), moon, latitude)
}
