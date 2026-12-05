const { app, BrowserWindow, Menu, Tray, protocol, net, session, dialog, screen, ipcMain, Notification } = require('electron')
const { readFileSync, writeFileSync, renameSync } = require('node:fs')
const { join, relative, resolve, isAbsolute } = require('node:path')
const { pathToFileURL } = require('node:url')
const { setTimeout: delay } = require('node:timers/promises')
const { createPortableUpdater, newerVersion, portableExecutable } = require('./updates.cjs')

const local = !app.isPackaged && process.argv.includes('--local')
const bundled = new URL('mo3en://dashboard/app.html')
const start = new URL(local ? 'http://127.0.0.1:5173/app.html' : app.isPackaged ? 'https://mo3en.app/app' : bundled.href)
const appIcon = join(__dirname, 'icon.png')
const dist = join(__dirname, '..', 'dist')
let window
let tray
let quitting = false
let openingDashboard = false
let usingBundledDashboard = false
const displayModes = ['windowed', 'workarea', 'fullscreen']
const defaultWindowSettings = { secondary: false, displayMode: 'windowed', background: false }
let windowSettings = { ...defaultWindowSettings }
const loginPath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath
const canStart = process.platform === 'win32' && app.isPackaged
const notifications = new Set()

protocol.registerSchemesAsPrivileged([{
  scheme: 'mo3en',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
}])

function sameOrigin(url, source) {
  try {
    const parsed = new URL(url)
    return parsed.protocol === source.protocol && parsed.host === source.host && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

function isDashboard(url) {
  if (typeof url !== 'string') return false
  return [start, bundled].some(source => sameOrigin(url, source) && new URL(url).pathname === source.pathname)
}

function protectSession() {
  const current = session.defaultSession
  if (app.isPackaged) {
    current.webRequest.onHeadersReceived({ urls: ['https://mo3en.app/app'] }, (details, callback) => {
      if (details.resourceType !== 'mainFrame') return callback({ responseHeaders: details.responseHeaders })
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': ['script-src \'self\'; object-src \'none\'; base-uri \'self\'; frame-ancestors \'none\'']
        }
      })
    })
  }
  const isAllowed = (contents, permission, requestingUrl) =>
    contents === window?.webContents && isDashboard(contents.getURL()) &&
    (sameOrigin(requestingUrl, start) || sameOrigin(requestingUrl, bundled)) &&
    ['notifications', 'geolocation'].includes(permission)
  current.setPermissionCheckHandler(isAllowed)
  current.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (!isAllowed(contents, permission, details.requestingUrl) || details.isMainFrame === false) {
      callback(false)
      return
    }
    if (permission === 'geolocation') {
      dialog.showMessageBox(window, {
        type: 'question', buttons: ['السماح', 'إلغاء'], defaultId: 1, cancelId: 1, title: 'موقع معين',
        message: 'السماح لمعين باستخدام موقع هذا الجهاز لمواقيت الصلاة والطقس؟'
      }).then(({ response }) => callback(response === 0), () => callback(false))
    } else callback(true)
  })
}

function serveApp(request) {
  if (!sameOrigin(request.url, bundled) || request.method !== 'GET') return new Response(null, { status: 403 })
  try {
    const pathname = decodeURIComponent(new URL(request.url).pathname)
    const target = resolve(dist, `.${pathname === '/' ? '/app.html' : pathname}`)
    const inside = relative(dist, target)
    if (!inside || inside.startsWith('..') || isAbsolute(inside)) return new Response(null, { status: 403 })
    return net.fetch(pathToFileURL(target).href)
  } catch {
    return new Response(null, { status: 400 })
  }
}

function showWindow() {
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}

function settingsPath() {
  return join(app.getPath('userData'), 'window-settings.json')
}

function writeJson(path, value) {
  writeFileSync(path + '.tmp', JSON.stringify(value), 'utf8')
  renameSync(path + '.tmp', path)
}

function readCity() {
  try {
    return JSON.parse(readFileSync(join(app.getPath('userData'), 'city.json'), 'utf8'))
  } catch {
    return null
  }
}

function readWindowSettings() {
  try {
    const value = JSON.parse(readFileSync(settingsPath(), 'utf8'))
    return {
      secondary: value.secondary === true,
      displayMode: displayModes.includes(value.displayMode) ? value.displayMode : value.fullscreen === true ? 'fullscreen' : 'windowed',
      background: value.background === true
    }
  } catch {
    return { ...defaultWindowSettings }
  }
}

function currentDisplayMode() {
  if (window.isFullScreen()) return 'fullscreen'
  return window.isMaximized() ? 'workarea' : 'windowed'
}

function setDisplayMode(mode) {
  if (window.isFullScreen() && mode !== 'fullscreen') window.setFullScreen(false)
  if (mode === 'fullscreen') window.setFullScreen(true)
  else if (mode === 'workarea' && !window.isMaximized()) window.maximize()
  else if (mode === 'windowed' && window.isMaximized()) window.unmaximize()
  return currentDisplayMode()
}

function exposeSettings() {
  return { ...windowSettings, canStart, version: app.getVersion(), usingBundledDashboard,
    startup: canStart && app.getLoginItemSettings({ path: loginPath }).openAtLogin, activeMode: currentDisplayMode() }
}

function applyWindowSettings(reposition) {
  const { secondary, displayMode } = windowSettings
  const primary = screen.getPrimaryDisplay()
  const display = secondary && screen.getAllDisplays().find(item => item.id !== primary.id)
  if (reposition && display && screen.getDisplayMatching(window.getBounds()).id !== display.id) {
    if (window.isFullScreen()) window.setFullScreen(false)
    if (window.isMaximized()) window.unmaximize()
    const { x, y, width, height } = display.workArea
    const size = window.getNormalBounds()
    const w = Math.min(size.width, width)
    const h = Math.min(size.height, height)
    window.setBounds({ x: x + Math.round((width - w) / 2), y: y + Math.round((height - h) / 2), width: w, height: h })
  }
  setDisplayMode(displayMode)
}

function installBridge() {
  const handle = (method, callback) => ipcMain.handle(`mo3en:${method}`, (event, ...args) => {
    if (event.sender !== window?.webContents || !event.senderFrame ||
      event.senderFrame !== window.webContents.mainFrame || !isDashboard(event.senderFrame.url)) throw new Error('Unauthorized window')
    return callback(...args)
  })
  handle('settings', exposeSettings)
  handle('save-settings', value => {
    if (!value || !displayModes.includes(value.displayMode) ||
      !['secondary', 'background', 'startup'].every(key => typeof value[key] === 'boolean')) {
      throw new Error('Invalid window settings')
    }
    const next = { secondary: value.secondary, displayMode: value.displayMode, background: value.background }
    writeJson(settingsPath(), next)
    const reposition = next.secondary && !windowSettings.secondary
    const adjust = reposition || windowSettings.displayMode !== next.displayMode
    windowSettings = next
    if (canStart && app.getLoginItemSettings({ path: loginPath }).openAtLogin !== value.startup) {
      app.setLoginItemSettings({ path: loginPath, openAtLogin: value.startup })
    }
    if (adjust) applyWindowSettings(reposition)
    return exposeSettings()
  })
  handle('display-mode', mode => {
    if (!displayModes.includes(mode)) throw new Error('Invalid display mode')
    return setDisplayMode(mode)
  })
  handle('window-control', control => {
    if (control === 'minimize') window.minimize()
    else if (control === 'close') window.close()
  })
  handle('city', readCity)
  handle('save-city', value => {
    if (!value || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 100 ||
      !Number.isFinite(value.latitude) || Math.abs(value.latitude) > 90 ||
      !Number.isFinite(value.longitude) || Math.abs(value.longitude) > 180) throw new Error('Invalid city')
    const { name, latitude, longitude, timeZone } = value
    if (timeZone !== undefined) new Intl.DateTimeFormat('en', { timeZone })
    writeJson(join(app.getPath('userData'), 'city.json'), { name, latitude, longitude, timeZone })
  })
  handle('notify', (title, message) => {
    if (!Notification.isSupported() || typeof title !== 'string' || typeof message !== 'string' || notifications.size >= 12) return false
    const native = new Notification({ title: title.slice(0, 130), body: message.slice(0, 450), icon: appIcon })
    notifications.add(native)
    const clean = () => notifications.delete(native)
    native.once('close', clean)
    native.once('failed', clean)
    native.once('click', () => { clean(); showWindow() })
    setTimeout(clean, 60_000).unref()
    native.show()
    return true
  })
}

async function openDashboard() {
  if (!window || window.isDestroyed() || openingDashboard || quitting) return
  openingDashboard = true
  try {
    usingBundledDashboard = false
    try {
      await window.loadURL(start.href, { extraHeaders: 'Cache-Control: no-cache\n' })
    } catch (error) {
      if (quitting || window.isDestroyed()) return
      if (!app.isPackaged) throw error
      usingBundledDashboard = true
      await window.loadURL(bundled.href)
    }
  } catch (error) {
    dialog.showErrorBox('تعذّر فتح معين', error.message)
    app.quit()
  } finally {
    openingDashboard = false
  }
}

function createWindow() {
  window = new BrowserWindow({
    title: 'معين', width: 1320, height: 920, minWidth: 380, minHeight: 480, show: false, frame: false,
    backgroundColor: '#f5f5f7', icon: appIcon, autoHideMenuBar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: join(__dirname, 'preload.cjs') }
  })
  window.once('ready-to-show', () => {
    applyWindowSettings(true)
    if (windowSettings.background) window.showInactive()
    else window.show()
  })
  for (const event of ['enter-full-screen', 'leave-full-screen', 'maximize', 'unmaximize']) {
    window.on(event, () => window.webContents.send('mo3en:display-mode-changed', currentDisplayMode()))
  }
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const restrictNavigation = (event, url) => { if (!isDashboard(url)) event.preventDefault() }
  window.webContents.on('will-navigate', restrictNavigation)
  window.webContents.on('will-redirect', restrictNavigation)
  window.on('close', event => {
    if (!quitting && tray) {
      event.preventDefault()
      window.hide()
    }
  })
  void openDashboard()
}

function createTray() {
  tray = new Tray(appIcon)
  tray.setToolTip('معين')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'إظهار معين', click: showWindow },
    { label: 'تحديث لوحة اليوم', click: () => void openDashboard() },
    { label: 'إبقاء النافذة في المقدمة', type: 'checkbox', click: menu => window.setAlwaysOnTop(menu.checked) },
    { type: 'separator' },
    { label: 'إنهاء معين', click: () => app.quit() }
  ]))
  tray.on('double-click', showWindow)
}

if (local) app.setPath('userData', join(app.getPath('appData'), 'Mo3en-local'))

const version = app.getVersion()
const instanceFile = canStart ? join(app.getPath('userData'), 'running-version.json') : null
const instanceData = canStart ? { version } : {}

function activeVersion() {
  try {
    const running = JSON.parse(readFileSync(instanceFile, 'utf8'))
    if (!Number.isInteger(running.pid) || running.pid < 1 || typeof running.version !== 'string') return null
    process.kill(running.pid, 0)
    return running.version
  } catch {
    return null
  }
}

async function openPortableVersion() {
  if (app.requestSingleInstanceLock(instanceData)) return true
  if (!canStart) return false
  const running = activeVersion()
  if (running && !newerVersion(version, running)) return false

  // A version with handoff support can quit after it receives the newer version.
  for (let attempt = 0; attempt < 12; attempt++) {
    await delay(150)
    if (app.requestSingleInstanceLock(instanceData)) return true
  }

  await app.whenReady()
  // Older releases only bring their existing window forward. Wait for the user to close it.
  while (true) {
    const result = await dialog.showMessageBox({
      type: 'info',
      title: `تشغيل معين ${version}`,
      message: 'هناك نسخة من معين تعمل في الخلفية.',
      detail: 'أنهِ النسخة المفتوحة من أيقونة معين بجانب ساعة ويندوز، ثم اضغط «فتح الإصدار الجديد».',
      buttons: ['فتح الإصدار الجديد', 'إلغاء'],
      defaultId: 0,
      cancelId: 1
    })
    if (result.response !== 0) return false
    if (app.requestSingleInstanceLock(instanceData)) return true
  }
}

async function startApplication() {
  if (!await openPortableVersion()) {
    app.quit()
    return
  }
  app.setName('معين')
  app.setAppUserModelId('app.mo3en.planner')
  app.on('before-quit', () => { quitting = true })
  app.on('second-instance', (_event, _argv, _directory, data) => {
    if (canStart && typeof data?.version === 'string' && newerVersion(data.version, version)) {
      app.quit()
    } else if (window) showWindow()
  })
  await app.whenReady()
  if (quitting) return
  if (instanceFile) {
    try { writeJson(instanceFile, { version, pid: process.pid }) }
    catch (error) { console.warn('Unable to record the running version', error) }
  }
  const updater = app.isPackaged && portableExecutable(process.env.PORTABLE_EXECUTABLE_FILE)
    ? createPortableUpdater({ appData: app.getPath('userData'), executable: loginPath, version })
    : null
  if (await updater?.applyPending()) {
    app.quit()
    return
  }
  if (quitting) return
  windowSettings = readWindowSettings()
  protocol.handle('mo3en', serveApp)
  protectSession()
  installBridge()
  createWindow()
  createTray()
  screen.on('display-added', () => { if (windowSettings.secondary) applyWindowSettings(true) })
  void updater?.check()
}

void startApplication().catch(error => {
  dialog.showErrorBox('تعذّر فتح معين', error.message)
  app.quit()
})
