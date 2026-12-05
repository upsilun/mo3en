import '@fontsource-variable/rubik'
import './landing.css'
import { readLocal } from './storage.js'

function applyTheme() {
  const dark = readLocal('mo3en.theme', 'light') === 'dark'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('[name="theme-color"]').content = dark ? '#151518' : '#ffffff'
}

applyTheme()
window.addEventListener('storage', event => {
  if (event.key === 'mo3en.theme') applyTheme()
})
