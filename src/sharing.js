import { collection, doc, query, where, onSnapshot, setDoc, updateDoc, deleteDoc, getDoc } from 'firebase/firestore'
import { escaped as e, icon } from './ui.js'
import { errorField } from './forms.js'
import { asDate } from './dates.js'

export const kindNames = { reminders: 'التذكيرات', tasks: 'المهام', notes: 'المفكرة' }
export const isSpace = id => /^s_[a-f0-9-]{36}$/.test(id)
export const sharedId = (space, id) => space + ':' + id
export function entryRef(db, id) {
  const [space, key] = id.split(':')
  if (!isSpace(space) || !/^[a-f0-9-]{36}$/.test(key)) throw new Error('معرّف العنصر غير صالح.')
  return doc(db, 'spaces', space, 'entries', key)
}

// A separate subscription per accepted list keeps private documents out of shared queries.
export function subscribeSpaces(db, user, emit, onError) {
  const lists = new Map()
  let owned = [], incoming = [], outgoing = [], alive = true
  const target = doc(db, 'inviteTargets', user.uid)
  getDoc(target).then(snapshot => {
    if (alive && !snapshot.exists()) return setDoc(target, { enabled: true })
  }).catch(error => { if (alive) onError(error) })

  function publish() {
    if (!alive) return
    const categories = [], items = [], notes = []
    for (const { category, entries } of lists.values()) {
      categories.push(category)
      const dest = category.kind === 'notes' ? notes : items
      dest.push(...entries)
    }
    emit({ incoming, outgoing, categories, items, notes })
  }
  function reconcile() {
    if (!alive) return
    const accepted = incoming.filter(i => i.status === 'accepted').map(i => ({ ...i.category, id: i.space }))
    const active = [...owned, ...accepted]
    for (const [id, list] of lists) {
      if (!active.some(c => c.id === id)) { list.stop(); lists.delete(id) }
    }
    for (const space of active) {
      if (lists.has(space.id)) continue
      const list = { category: { ...space, shared: true }, entries: [] }
      lists.set(space.id, list)
      list.stop = onSnapshot(collection(db, 'spaces', space.id, 'entries'), snapshot => {
        if (lists.get(space.id) !== list) return
        list.entries = snapshot.docs.map(row => ({
          ...row.data(), id: sharedId(space.id, row.id), shared: true
        })).filter(row => space.kind === 'notes' || [row.start, row.end, row.repeatStart, row.repeatEnd]
          .every(date => !date || Number.isFinite(asDate(date).getTime())))
        publish()
      }, error => {
        if (lists.get(space.id) !== list) return
        lists.delete(space.id)
        publish()
        if (error.code !== 'permission-denied') onError(error)
      })
    }
    publish()
  }
  function listen(path, field, assign) {
    return onSnapshot(query(collection(db, path), where(field, '==', user.uid)), { includeMetadataChanges: true }, snap => {
      if (!alive) return
      // Pending space/accept writes don't grant server reads until committed.
      if (snap.metadata.hasPendingWrites || snap.metadata.fromCache) return
      assign(snap.docs.map(d => ({ ...d.data(), id: d.id })))
      reconcile()
    }, onError)
  }
  const stops = [
    listen('spaces', 'owner', rows => { owned = rows }),
    listen('invitations', 'recipient', rows => { incoming = rows }),
    listen('invitations', 'owner', rows => { outgoing = rows })
  ]
  return () => {
    alive = false
    for (const stop of stops) stop()
    for (const list of lists.values()) list.stop()
  }
}

export function shareActions(db, auth) {
  const invite = id => doc(db, 'invitations', id)
  return {
    createSpace: (id, data) => setDoc(doc(db, 'spaces', id), { ...data, owner: auth.currentUser.uid }),
    invite: async (id, recipient) => {
      const { uid, email } = auth.currentUser
      if (recipient === uid) throw new Error('أنت مالك التصنيف.')
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(recipient)) throw new Error('الصق معرّف معين من الوارد.')
      const category = (await getDoc(doc(db, 'spaces', id))).data()
      if (category?.owner !== uid) throw new Error('تعذّر الوصول للتصنيف.')
      const { title, color, kind } = category
      return setDoc(invite(id + '_' + recipient), {
        space: id, category: { title, color, kind, owner: uid }, owner: uid, recipient,
        sender: email, status: 'pending'
      })
    },
    accept: id => updateDoc(invite(id), { status: 'accepted' }),
    withdraw: id => deleteDoc(invite(id))
  }
}

export function inboxMarkup(state) {
  const waiting = state.incoming.filter(i => i.status === 'pending')
  return `<section class="inbox">
    <div class="my-code"><p>معرّف دعوتك</p>
      <button class="text-button" type="button" data-action="copy-id">${icon('copy')} نسخ المعرّف</button>
      <code dir="ltr">${e(state.user.uid)}</code>
    </div>
    <p class="form-note">أرسل معرّفك لمن يريد دعوتك إلى تصنيف مشترك.</p>
    <div class="invitations">${waiting.map(i => `<article class="invite-card">
      <span class="muted">${kindNames[i.category.kind]}</span><h3>${e(i.category.title)}</h3>
      <p>دعوة من <bdi>${e(i.sender)}</bdi></p>
      <small>يستطيع كل عضو عرض عناصر هذا التصنيف وإضافتها وتعديلها وحذفها.</small>
      <div class="chips"><button class="button primary" type="button" data-action="accept" data-id="${i.id}">قبول</button>
      <button class="text-button" type="button" data-action="withdraw" data-id="${i.id}">رفض</button></div>
    </article>`).join('') || '<p class="muted inbox-empty">ما عندك دعوات جديدة</p>'}</div>
  </section>`
}

export function membersMarkup(state, category) {
  const owner = category.owner === state.user.uid
  const member = state.incoming.find(i => i.space === category.id)
  return `<section class="members" data-id="${category.id}">
    <p class="form-note">${kindNames[category.kind]} · كل عضو يقدر يضيف ويعدّل ويحذف عناصر هذا التصنيف فقط.</p>
    ${owner ? `<form class="form" data-form="invite" data-id="${category.id}">
      <label>معرّف المستخدم في معين<input name="recipient" required dir="ltr" maxlength="128" autocomplete="off"></label>
      <small class="muted">اطلب منه نسخ المعرّف من الوارد. سيظهر له بريدك مع الدعوة.</small>
      ${errorField}<button type="submit" class="button primary">${icon('send')} إرسال دعوة</button>
    </form>
    <div class="member-list">${membersList(state, category.id)}</div>` :
    `<p>المالك <bdi>${e(member?.sender)}</bdi></p>
    <button type="button" class="button danger" data-action="leave" data-id="${member?.id}">مغادرة التصنيف</button>`}
  </section>`
}

export function membersList(state, id) {
  return state.outgoing.filter(i => i.space === id).map(i => `<div class="member-row">
    <div><small>${i.status === 'accepted' ? 'عضو' : 'بانتظار القبول'}</small><code dir="ltr">${e(i.recipient)}</code></div>
    <button type="button" class="text-button" data-action="withdraw" data-id="${i.id}">${i.status === 'accepted' ? 'إزالة العضو' : 'إلغاء الدعوة'}</button>
  </div>`).join('')
}
