import './winter.css'
import snowflake from 'lucide/icons/snowflake.svg?raw'
import { readLocal } from './storage.js'

export function installSnow(container) {
  const button = document.querySelector('.snow-toggle')
  const key = 'mo3en.snow'
  const layer = document.createElement('div')
  layer.className = 'snow-layer'
  layer.setAttribute('aria-hidden', 'true')
  button.innerHTML = snowflake
  let active = readLocal(key, false) === true
  function render() {
    button.hidden = ![11, 0, 1].includes(new Date().getMonth())
    button.setAttribute('aria-pressed', active)
    button.title = active ? 'إيقاف الثلج' : 'تشغيل الثلج'
    button.setAttribute('aria-label', button.title)
    if (!active || button.hidden) { layer.remove(); return }
    if (layer.isConnected) return
    layer.replaceChildren()
    for (let n = 0; n < 42; n++) {
      const flake = document.createElement('span')
      flake.style.left = Math.random() * 100 + '%'
      flake.style.top = Math.random() * 100 + '%'
      flake.style.width = 2 + Math.random() * 4 + 'px'
      flake.style.animationDuration = 13 + Math.random() * 18 + 's'
      flake.style.animationDelay = -Math.random() * 31 + 's'
      layer.append(flake)
    }
    container.prepend(layer)
  }
  button.addEventListener('click', () => {
    active = !active
    render()
    try { localStorage.setItem(key, JSON.stringify(active)) } catch { /* Session only */ }
  })
  window.addEventListener('storage', event => {
    if (event.key === key) { active = readLocal(key, false) === true; render() }
  })
  setInterval(render, 3600000)
  render()
}
