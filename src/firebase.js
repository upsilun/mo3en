import { initializeApp } from 'firebase/app'
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, collection, doc, getDocFromServer, onSnapshot, setDoc, deleteDoc, updateDoc, FieldPath, increment, runTransaction } from 'firebase/firestore'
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
      update({ items: [], categories: [], notes: [], preferences, recurrenceReady: false, user: null })
      return
    }
    const state = { items: [], itemsReady: false, categories: [], notes: [], preferences, recurrenceReady: false, user }
    update({ ...state })
    getDocFromServer(doc(groupRef(user.uid, 'features'), 'recurrence')).then(() => {
      if (auth.currentUser?.uid !== user.uid) return
      state.recurrenceReady = true
      update({ ...state })
    }).catch(() => {})
    for (const group of ['items', 'categories', 'notes']) {
      cleanup.push(onSnapshot(groupRef(user.uid, group), snapshot => {
        if (auth.currentUser?.uid !== user.uid) return
        state[group] = snapshot.docs.map(record => ({ ...record.data(), id: record.id }))
        if (group === 'items' && !snapshot.metadata.fromCache) state.itemsReady = true
        update({ ...state })
      }, onError))
    }
    cleanup.push(onSnapshot(doc(groupRef(user.uid, 'preferences'), 'main'), snapshot => {
      if (auth.currentUser?.uid !== user.uid) return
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
    openNote: id => updateDoc(record('notes', id), { opens: increment(1) }),
    saveNote: (id, value, original, newTasks = []) => {
      const reference = record('notes', id)
      const pending = newTasks.map(({ id, ...task }) => [record('items', id), task])
      return runTransaction(db, async transaction => {
        const current = await transaction.get(reference)
        if (current.data()?.updatedAt !== original?.updatedAt) {
          throw new Error('تغيّرت الملاحظة في جلسة أخرى. انسخ تعديلاتك وافتح الملاحظة من جديد.')
        }
        const updatedAt = Math.max(Date.now(), (original?.updatedAt ?? 0) + 1)
        for (const [ref, task] of pending) transaction.set(ref, task)
        if (original) transaction.update(reference, { ...value, updatedAt })
        else transaction.set(reference, { ...value, updatedAt, opens: 0 })
        return { ...original, ...value, id, updatedAt }
      })
    },
    remove: (group, id) => deleteDoc(record(group, id)),
    complete: (id, done) => updateDoc(record('items', id), new FieldPath('completed', 'task'), done)
  }
}
