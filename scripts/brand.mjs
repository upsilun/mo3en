import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

// The six rounded arms share a single outline. The centre is a transparent glint.
const star = `M-54 -92V-141a54 54 0 0 1 108 0V-92
L96 -116a54 54 0 0 1 54 93L110 0l40 23a54 54 0 0 1 -54 93L54 92v49a54 54 0 0 1 -108 0V92
l-42 24a54 54 0 0 1 -54 -93L-110 0l-40 -23a54 54 0 0 1 54 -93Z
M0 -62Q10 -14 61 0Q10 14 0 62Q-10 14 -61 0Q-10 -14 0 -62Z`
const ink = '#1b1b1f'
const out = 'design/brand'
const temp = resolve('release/brand')
const render = (...args) => execFileSync(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', 'icon', ...args])
mkdirSync(out, { recursive: true })
mkdirSync(temp, { recursive: true })
for (const [name, fill, tile] of [
  ['star-black', ink], ['star-white', '#fff'],
  ['icon-dark', '#fff', ink], ['icon-light', ink, '#fff']
]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="-260 -260 520 520">
${tile ? `  <rect x="-260" y="-260" width="520" height="520" rx="118" fill="${tile}"/>\n` : ''}  <path fill="${fill}" fill-rule="evenodd" d="${star}"/>
</svg>\n`
  const file = out + '/' + name
  writeFileSync(file + '.svg', svg)
  render(file + '.svg', '-o', temp, '-p', '1024')
  copyFileSync(resolve(temp, '1024x1024.png'), file + '.png')
}
render(out + '/icon-dark.svg', '-o', temp)
for (const file of ['icon.png', 'icon.ico']) copyFileSync(resolve(temp, file), 'src-tauri/icons/' + file)
copyFileSync(resolve(temp, 'icon.png'), 'public/mo3en-icon.png')
