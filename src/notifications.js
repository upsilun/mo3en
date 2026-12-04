let worker

function registerWorker() {
  if (!('serviceWorker' in navigator)) return Promise.resolve(null)
  return worker ??= navigator.serviceWorker.register('./notifications-sw.js')
    .then(() => navigator.serviceWorker.ready).catch(() => null)
}

export async function sendSystemNotification(title, message, tag) {
  if (window.mo3enDesktop) {
    try { return await window.mo3enDesktop.notify(title, message) } catch { return false }
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return false
  try {
    const registration = await registerWorker()
    if (registration) await registration.showNotification(title, { body: message, tag })
    else new Notification(title, { body: message, tag })
    return true
  } catch { return false }
}

export async function requestSystemNotifications() {
  if (window.mo3enDesktop) return 'granted'
  if (!('Notification' in window)) return 'unsupported'
  return Notification.requestPermission()
}
