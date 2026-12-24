import {test} from 'node:test'
import assert from 'node:assert/strict'
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, doc, getDoc, getDocs, collection, setDoc, deleteDoc, updateDoc, setLogLevel, query, where } from 'firebase/firestore/lite'
import { recordValue } from '../mcp/records.mjs'
import { linkChoices } from '../src/link-choices.js'

test('Link choices hide finished or expired records, including past timed reminders, until requested', () => {
  const task = {kind:'tasks',start:'2026-10-01',mode:'day',repeat:'once'}
  const alert = {kind:'reminders',start:'2026-10-05',time:'14:00'}
  const {active, previous} = linkChoices([task,{...task,end:'2026-10-05'}, {...task,start:'2026-10-08',completed:{task:true}},
    alert, {...alert,time:''}, {...alert,repeat:'daily'}, {...alert,time:'18:00'}], 'Asia/Riyadh', new Date('2026-10-05T12:00:00Z'))
  assert.equal(previous.length,3)
  assert.deepEqual(active.map(r=>r.date),['2026-10-05','2026-10-05','2026-10-05','2026-10-06'])
})

test('Shared list boundaries and independent private data', {skip:process.env.MO3EN_EMULATORS !== '1'}, async t => {
  setLogLevel('silent')
  async function account() {
    const app = initializeApp({projectId:'demo-mo3en',apiKey:'demo-mo3en'},crypto.randomUUID())
    t.after(()=>deleteApp(app))
    const db=getFirestore(app)
    connectFirestoreEmulator(db,'127.0.0.1',8080)
    const auth=getAuth(app)
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true})
    const email=crypto.randomUUID()+'@example.org'
    const {user:{uid}}=await createUserWithEmailAndPassword(auth,email,crypto.randomUUID())
    const ref=path=>doc(db,path)
    await setDoc(ref('inviteTargets/'+uid),{enabled:true})
    return {db,uid,email,ref}
  }
  const [a,b,c]=await Promise.all([account(),account(),account()])
  const deny=promise=>assert.rejects(promise,e=>e.code==='permission-denied')
  const privatePath='users/'+a.uid+'/'
  await setDoc(a.ref(privatePath+'goals/g'),{title:'goal',group:'',progress:80,deadline:'',steps:[],updatedAt:1})
  await setDoc(a.ref(privatePath+'goalGroups/g'),{title:'2026'})
  await setDoc(a.ref(privatePath+'categories/n'),{kind:'notes',title:'notes',color:'#334477'})
  await setDoc(a.ref(privatePath+'notes/n'),{...recordValue('notes',{title:'private'}),category:'n'})
  await deny(getDoc(c.ref('inviteTargets/'+b.uid)))
  for(const kind of ['tasks','notes','reminders']) {
    const space='s_'+crypto.randomUUID()
    const category={kind,owner:a.uid,color:'#123456',title:kind}
    const invitation={space,category,owner:a.uid,recipient:b.uid,sender:a.email,status:'pending'}
    const key='invitations/'+space+'_'+b.uid
    const path='spaces/'+space+'/entries/'+crypto.randomUUID()
    const value={...recordValue(kind, kind==='notes'?{title:'notes'}:{title:kind,start:'2026-12-24'}),category:space}
    await setDoc(a.ref('spaces/'+space),category)
    await setDoc(a.ref(path),value)
    await deny(setDoc(c.ref(key),invitation))
    await deny(setDoc(a.ref(key),{...invitation,status:'accepted'}))
    await setDoc(a.ref(key),invitation)
    await deny(getDoc(b.ref(path)))
    await deny(updateDoc(a.ref(key),{status:'accepted'}))
    await deny(updateDoc(c.ref(key),{status:'accepted'}))
    await deny(getDoc(c.ref(key)))
    assert.equal((await getDocs(query(collection(b.db,'invitations'),where('recipient','==',b.uid)))).size,1)
    await updateDoc(b.ref(key),{status:'accepted'})
    assert.equal((await getDoc(b.ref(path))).data().title,kind)
    await updateDoc(b.ref(path),{title:'edited'})
    assert.equal((await getDoc(a.ref(path))).data().title,'edited')
    for(const key of ['goals/g','goalGroups/g','notes/n']) await deny(getDoc(b.ref(privatePath+key)))
    await deny(updateDoc(b.ref(path),{category:'wrong'}))
    if (kind==='notes') await deny(updateDoc(b.ref(path),{linkedIds:['secret']}))
    await deny(getDoc(c.ref(path)))
    await deny(deleteDoc(c.ref(path)))
    await deleteDoc(a.ref(key))
    await deny(getDoc(b.ref(path)))
    await deny(updateDoc(b.ref(path),{title:'blocked'}))
  }
})
