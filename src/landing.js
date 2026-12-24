import '@fontsource-variable/rubik'
import './landing.css'
import { readLocal } from './storage.js'
import { installSnow } from './winter.js'

installSnow(document.querySelector('.hero'))
const previews = import.meta.glob('./landing-media/{dashboard,notes,tasks}-*.webp', { eager: true, import: 'default' })
const shot = document.querySelector('#demo-shot')
const scene = document.querySelector('.product-scene')
const demos = document.querySelectorAll('[data-demo]')
function showDemo(button) {
  const section = button.dataset.demo
  const theme = document.documentElement.dataset.theme
  for (const item of demos) item.setAttribute('aria-pressed', item === button)
  scene.dataset.section = section
  shot.src = previews[`./landing-media/${section}-${theme}.webp`]
  shot.alt = `معاينة ${button.textContent} في معين`
  scene.querySelector('.product-caption span:nth-child(2)').textContent = button.textContent
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    shot.animate([{ opacity: .55 }, { opacity: 1 }], { duration: 250 })
  }
}
for (const button of demos) button.addEventListener('click', () => showDemo(button))

function applyTheme() {
  const dark = readLocal('mo3en.theme', 'light') === 'dark'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  showDemo(document.querySelector('[data-demo][aria-pressed="true"]'))
  document.querySelector('[name="theme-color"]').content = dark ? '#151518' : '#ffffff'
}

applyTheme()
window.addEventListener('storage', event => {
  if (event.key === 'mo3en.theme') applyTheme()
})

const path = 'C:/mo3en/mcp/server.mjs'
const formats = {
  json: JSON.stringify({ mcpServers: { mo3en: { command: 'node', args: [path] } } }, null, 2),
  toml: `[mcp_servers.mo3en]\ncommand = "node"\nargs = ["${path}"]`
}
const code = document.querySelector('#agent-config')
const copy = document.querySelector('#copy-config')
const buttons = document.querySelectorAll('[data-config]')
code.textContent = formats.json
let reset
for (const button of buttons) button.addEventListener('click', () => {
  for (const item of buttons) item.setAttribute('aria-pressed', item === button)
  code.textContent = formats[button.dataset.config]
  copy.textContent = 'نسخ الإعدادات'
})
copy.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(code.textContent)
    copy.textContent = 'تم النسخ'
  } catch {
    window.getSelection().selectAllChildren(code)
    copy.textContent = 'انسخ النص المحدّد'
  }
  clearTimeout(reset)
  reset = setTimeout(() => { copy.textContent = 'نسخ الإعدادات' }, 2500)
})
