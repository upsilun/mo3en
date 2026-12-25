import { initializeApp } from 'firebase/app'
import { updateProfile } from 'firebase/auth'
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, collection, doc, getDocFromServer, onSnapshot, setDoc, deleteDoc, updateDoc, FieldPath, increment, runTransaction } from 'firebase/firestore'
import { config, preferences, useEmulators } from './storage.js'
import { entryRef, isSpace, sharedId, shareActions, subscribeSpaces } from './sharing.js'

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
      update({ items: [], categories: [], notes: [], goals: [], goalGroups: [], incoming: [], outgoing: [], preferences, recurrenceReady: false, user: null })
      return
    }
    const state = { items: [], itemsReady: false, categories: [], notes: [], goals: [], goalGroups: [], preferences, recurrenceReady: false, user }
    let shared = { items: [], categories: [], notes: [], incoming: [], outgoing: [] }
    function publish() {
      if (auth.currentUser?.uid !== user.uid) return
      update({ ...state, incoming: shared.incoming, outgoing: shared.outgoing,
        items: state.items.concat(shared.items), notes: state.notes.concat(shared.notes),
        categories: state.categories.concat(shared.categories) })
    }
    publish()
    cleanup.push(subscribeSpaces(db, user, data => { shared = data; publish() }, onError))
    getDocFromServer(doc(groupRef(user.uid, 'features'), 'recurrence')).then(() => {
      if (auth.currentUser?.uid !== user.uid) return
      state.recurrenceReady = true
      publish()
    }).catch(() => {})
    for (const group of ['items', 'categories', 'notes', 'goals', 'goalGroups']) {
      cleanup.push(onSnapshot(groupRef(user.uid, group), snapshot => {
        if (auth.currentUser?.uid !== user.uid) return
        state[group] = snapshot.docs.map(record => ({ ...record.data(), id: record.id }))
        if (group === 'items' && !snapshot.metadata.fromCache) state.itemsReady = true
        publish()
      }, onError))
    }
    cleanup.push(onSnapshot(doc(groupRef(user.uid, 'preferences'), 'main'), snapshot => {
      if (auth.currentUser?.uid !== user.uid) return
      state.preferences = { ...preferences, ...snapshot.data() }
      publish()
    }, onError))
  }, onError)

  function record(group, id) {
    if (!auth.currentUser) throw new Error('auth/required')
    if ((group === 'items' || group === 'notes') && id.includes(':')) return entryRef(db, id)
    return doc(groupRef(auth.currentUser.uid, group), id)
  }
  return {
    ...shareActions(db, auth),
    saveGoal: (id, value, expected, newGroup) => {
      const ref = record('goals', id)
      const group = newGroup && record('goalGroups', value.group)
      return runTransaction(db, async tx => {
        const current = (await tx.get(ref)).data()
        if (current?.updatedAt !== expected) throw new Error('تغيّر الهدف. افتحه مجددًا لتحديثه.')
        if (group) tx.set(group, { title: newGroup })
        tx.set(ref, { ...value, updatedAt: Math.max(Date.now(), (expected || 0) + 1) })
      })
    },
    signIn: (email, password) => signInWithEmailAndPassword(auth, email, password),
    signUp: (email, password) => createUserWithEmailAndPassword(auth, email, password),
    resetPassword: email => sendPasswordResetEmail(auth, email),
    renameAccount: displayName => updateProfile(auth.currentUser, {displayName}),
    signOut: () => signOut(auth),
    put: (group, id, value) => {
      const key = group === 'items' && isSpace(value.category) ? sharedId(value.category, id) : id
      return setDoc(record(group, key), value, { merge: true })
    },
    updateItem: (id, value) => updateDoc(record('items', id), value),
    openNote: id => updateDoc(record('notes', id), { opens: increment(1) }),
    saveNote: (id, value, original, newTasks = []) => {
      const shared = isSpace(value.category)
      if (shared && (newTasks.length || value.linkedIds)) throw new Error('روابطك الشخصية لا تُشارك. أزلها أو اختر تصنيفًا خاصًا.')
      const key = shared && !original ? sharedId(value.category, id) : id
      const reference = record('notes', key)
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
        return { ...original, ...value, id: key, updatedAt, shared }
      })
    },
    remove: (group, id) => deleteDoc(record(group, id)),
    complete: (id, done) => updateDoc(record('items', id), new FieldPath('completed', 'task'), done)
  }
}
