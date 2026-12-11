(() => {
  const { origin, pathname } = window.location
  const dashboard = origin === 'https://mo3en.app' && pathname === '/app'
  const bundled = (origin === 'http://tauri.localhost' || origin === 'https://tauri.localhost') && pathname === '/app.html'
  const development = origin === 'http://127.0.0.1:5173' && pathname === '/app.html'
  if (window.top !== window || (!dashboard && !bundled && !development)) return

  const invoke = (command, args) => window.__TAURI_INTERNALS__.invoke(command, args)
  const getSettings = () => invoke('desktop_settings')

  Object.defineProperty(window, 'mo3enDesktop', {
    value: Object.freeze({
      getSettings,
      saveSettings: settings => invoke('save_desktop_settings', { settings }),
      setDisplayMode: mode => invoke('set_display_mode', { mode }),
      onDisplayMode: callback => {
        let pending
        const sync = () => {
          clearTimeout(pending)
          pending = setTimeout(() => {
            getSettings().then(settings => callback(settings.activeMode)).catch(() => {})
          }, 100)
        }
        window.addEventListener('resize', sync)
        window.addEventListener('focus', sync)
      },
      windowControl: control => invoke('window_control', { control }),
      getCity: () => invoke('desktop_city'),
      saveCity: city => invoke('save_desktop_city', { city }),
      notify: (title, message) => invoke('desktop_notify', { title, message })
    })
  })

  document.addEventListener('mousedown', event => {
    if (event.button === 0 && event.target instanceof Element && event.target.closest('#window-bar') &&
      !event.target.closest('button, a')) {
      invoke('window_control', { control: 'drag' }).catch(() => {})
    }
  })
})()
