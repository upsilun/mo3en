import { AsyncEntry } from '@napi-rs/keyring'
import { initializeApp, initializeServerApp, deleteApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, setLogLevel } from 'firebase/firestore/lite'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Firestore can include document values in diagnostic logs. Keep stdio reserved for MCP.
setLogLevel('silent')
const environment = fileURLToPath(new URL('../.env.local', import.meta.url))
if (existsSync(environment)) process.loadEnvFile(environment)
const emulated = process.env.MO3EN_EMULATORS === '1'
const config = emulated ? { projectId: 'demo-mo3en', apiKey: 'demo-mo3en' } : {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN
}
const keyring = new AsyncEntry('app.mo3en.mcp', config.projectId || 'unconfigured')
const emulator = 'http://127.0.0.1:9099'
const refreshHost = emulated ? emulator + '/securetoken.googleapis.com' : 'https://securetoken.googleapis.com'

function authFor(app) {
  const auth = getAuth(app)
  if (emulated) connectAuthEmulator(auth, emulator, { disableWarnings: true })
  return auth
}

export async function login(email, password) {
  const app = initializeApp(config)
  try {
    const { user } = await signInWithEmailAndPassword(authFor(app), email, password)
    await keyring.setPassword(user.refreshToken)
  } finally { await deleteApp(app) }
}

export const logout = () => keyring.deleteCredential()

let session
let connecting
async function connect() {
  if (!config.apiKey || !config.projectId) throw new Error('Set Firebase web configuration in .env.local first.')
  const token = await keyring.getPassword()
  if (!token) throw new Error('Run npm run mcp:login in a personal terminal first.')
  if (token === session?.token && session.expires > Date.now()) return session
  const response = await fetch(`${refreshHost}/v1/token?key=${encodeURIComponent(config.apiKey)}`, {
    method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: token }),
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('Session expired. Run npm run mcp:login again.')
  const data = await response.json()
  const app = initializeServerApp(config, { authIdToken: data.id_token })
  try {
    const auth = authFor(app)
    await auth.authStateReady()
    const uid = auth.currentUser?.uid
    if (!uid || uid !== data.user_id) throw new Error('Could not verify the Mo3en account.')
    const db = getFirestore(app)
    if (emulated) connectFirestoreEmulator(db, '127.0.0.1', 8080)
    const nextToken = data.refresh_token || token
    if (token !== await keyring.getPassword()) throw new Error('The connected account changed. Retry the request.')
    if (nextToken !== token) await keyring.setPassword(nextToken)
    if (session) await deleteApp(session.app)
    session = { app, db, uid, token: nextToken, expires: Date.now() + 50 * 60_000 }
    return session
  } catch (error) {
    await deleteApp(app)
    throw error
  }
}

export async function connection() {
  connecting ??= connect().finally(() => { connecting = null })
  const { db, uid } = await connecting
  return { db, uid }
}
