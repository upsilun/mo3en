export const preferences = { smart: false, hour24: false, theme: 'light', alerts: false, lead: 10 }
export const useEmulators = import.meta.env.DEV && import.meta.env.MODE === 'emulators'
export const config = useEmulators ? { apiKey: 'demo-mo3en', projectId: 'demo-mo3en' } : {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
}

export function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback }
  catch { return fallback }
}
