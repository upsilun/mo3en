import { initializeApp } from 'firebase/app'
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, collection, doc, getDocFromServer, onSnapshot, setDoc, deleteDoc, updateDoc, FieldPath, deleteField } from 'firebase/firestore'
import { config, preferences, useEmulators } from './storage.js'

export function cloudStorageBackend(update, onError) {
  const app = initializeApp(config)
  const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  const db = getFirestore(app)
  if (useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  }
  let cleanup = []
  const groupRef = (uid, group) => collection(db, 'users', uid, group)
  onAuthStateChanged(auth, user => {
    for (const stop of cleanup) stop()
    cleanup = []
    if (!user) {
      update({ items: [], categories: [], preferences, recurrenceReady: false, user: null })
      return
    }
    const state = { items: [], categories: [], preferences, recurrenceReady: false, user }
    update({ ...state })
    getDocFromServer(doc(groupRef(user.uid, 'features'), 'recurrence')).then(() => {
      if (auth.currentUser?.uid !== user.uid) return
      state.recurrenceReady = true
      update({ ...state })
    }).catch(() => {})
    for (const group of ['items', 'categories']) {
      cleanup.push(onSnapshot(groupRef(user.uid, group), snapshot => {
        state[group] = snapshot.docs.map(record => ({ ...record.data(), id: record.id }))
        update({ ...state })
      }, onError))
    }
    cleanup.push(onSnapshot(doc(groupRef(user.uid, 'preferences'), 'main'), snapshot => {
      state.preferences = { ...preferences, ...snapshot.data() }
      update({ ...state })
    }, onError))
  }, onError)

  function record(group, id) {
    if (!auth.currentUser) throw new Error('auth/required')
    return doc(groupRef(auth.currentUser.uid, group), id)
  }
  return {
    signIn: (email, password) => signInWithEmailAndPassword(auth, email, password),
    signUp: (email, password) => createUserWithEmailAndPassword(auth, email, password),
    resetPassword: email => sendPasswordResetEmail(auth, email),
    signOut: () => signOut(auth),
    put: (group, id, value) => setDoc(record(group, id), value, { merge: true }),
    updateItem: (id, value) => updateDoc(record('items', id), value),
    remove: (group, id) => deleteDoc(record(group, id)),
    complete: (item, occurrence, done) => updateDoc(record('items', item.id), new FieldPath('completed', occurrence), done ? true : deleteField())
  }
}
