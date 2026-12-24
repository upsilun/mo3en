import '@fontsource-variable/rubik'
import './landing.css'
import './connect.css'
import { initializeApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth'
import { getFirestore, connectFirestoreEmulator, doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { config, readLocal, useEmulators } from './storage.js'
import { callbackFor, permissions, recent, newGrant } from './grants.js'

document.documentElement.dataset.theme = readLocal('mo3en.theme', 'light') === 'dark' ? 'dark' : 'light'
const $ = selector => document.querySelector(selector)
const app = initializeApp(config)
const auth = getAuth(app)
const db = getFirestore(app)
if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
}
let request
let unsubscribe
const form = $('form')
const reference = uid => doc(db, 'users', uid, 'features', 'mcp')
const message = text => { $('#error').textContent = text }
function list(connections) {
  const root = $('#list')
  root.replaceChildren()
  for (const [id, entry] of Object.entries(recent(connections))) {
    const card = document.createElement('article')
    const title = document.createElement('strong')
    const detail = document.createElement('small')
    title.textContent = entry.name
    const access = entry.code ? 'بانتظار اكتمال الربط' : entry.scope.includes('write') ? 'قراءة وتعديل' : 'قراءة فقط'
    detail.textContent = new URL(entry.redirect).host + ' · ' + access + ' · حتى ' + new Date(entry.expires).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')
    title.append(detail)
    const remove = document.createElement('button')
    remove.textContent = 'فصل'
    remove.onclick = async () => {
      remove.disabled = true
      const ref = reference(auth.currentUser.uid)
      try {
        await runTransaction(db, async tx => {
          const remaining = recent((await tx.get(ref)).data()?.connections)
          delete remaining[id]
          tx.set(ref, permissions(remaining))
        })
      } catch { message('تعذّر الفصل. أعد المحاولة.'); remove.disabled = false }
    }
    card.append(title, remove)
    root.append(card)
  }
  if (!root.childElementCount) root.textContent = 'ما عندك اتصالات نشطة حاليًا.'
}

form.onsubmit = async event => {
  event.preventDefault()
  $('form button').disabled = true
  try { await signInWithEmailAndPassword(auth, form.elements.email.value.trim(), form.elements.password.value) }
  catch { message('تعذّر الدخول. تحقّق من حساب معين والاتصال بالإنترنت.') }
  finally { form.elements.password.value = ''; $('form button').disabled = false }
}
$('#switch').onclick = () => signOut(auth)
$('#deny').onclick = () => location.replace(callbackFor(request))
$('#write input').onchange = event => {
  $('#allow').textContent = event.target.checked ? 'السماح بالقراءة والتعديل' : 'السماح بالقراءة'
}
$('#allow').onclick = async () => {
  const user = auth.currentUser
  if (!user || !request) return
  for (const b of document.querySelectorAll('button,input')) b.disabled = true
  try {
    const { id, grant, code } = await newGrant(user.uid, request, $('#write input').checked)
    const ref = reference(user.uid)
    await runTransaction(db, async tx => {
      const connections = recent((await tx.get(ref)).data()?.connections)
      if (Object.keys(connections).length >= 12) throw new Error('limit')
      connections[id] = grant
      tx.set(ref, permissions(connections))
    })
    location.replace(callbackFor(request, code))
  } catch (error) {
    message(error.message === 'limit' ? 'عندك 12 اتصالًا. افصل أحدها من إدارة الاتصالات أولًا.' : 'تعذّر منح الصلاحية. أعد المحاولة.')
    for (const b of document.querySelectorAll('button,input')) b.disabled = false
  }
}

async function start() {
  if (location.search) {
    const response = await fetch('/api/authorize', { method: 'POST', body: new URLSearchParams(location.search) })
    if (!response.ok) throw new Error()
    request = await response.json()
    $('h1').textContent = 'السماح بربط الوكيل؟'
    $('#client').textContent = request.name
    $('code').textContent = request.redirect
    $('#write').hidden = !request.scope.includes('planner.write')
  }
  onAuthStateChanged(auth, user => {
    unsubscribe?.()
    message('')
    $('#list').replaceChildren()
    $('#write input').checked = false
    $('#allow').textContent = 'السماح بالقراءة'
    $('#status').textContent = user ? '' : 'سجّل دخولك بحساب معين للمتابعة.'
    form.hidden = Boolean(user)
    $('#account').hidden = !user
    $('#account bdi').textContent = user?.email || ''
    $('#manage').hidden = !user || !!request
    $('#consent').hidden = !user || !request
    if (user && !request) unsubscribe = onSnapshot(reference(user.uid), snapshot => list(snapshot.data()?.connections),
      () => message('تعذّر تحميل الاتصالات.'))
  })
}
start().catch(() => { $('#status').textContent = 'طلب الربط غير صالح. ابدأ اتصالًا جديدًا من وكيلك وتحقّق من رابط الخادم.' })
