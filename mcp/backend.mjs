import { initializeApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword } from 'firebase/auth'
import { getFirestore, setLogLevel } from 'firebase/firestore/lite'

setLogLevel('silent')
let broker
let signingIn
export async function database() {
  if (!process.env.MCP_BROKER_SECRET || !process.env.MCP_BROKER_EMAIL) throw new Error('Missing server configuration')
  broker ??= initializeApp({ projectId: process.env.VITE_FIREBASE_PROJECT_ID,
    apiKey: process.env.VITE_FIREBASE_API_KEY, authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN }, 'mo3en-broker')
  const auth = getAuth(broker)
  if (!auth.currentUser) {
    signingIn ??= signInWithEmailAndPassword(auth, process.env.MCP_BROKER_EMAIL, process.env.MCP_BROKER_SECRET)
      .finally(() => { signingIn = undefined })
    await signingIn
  }
  return getFirestore(broker)
}
