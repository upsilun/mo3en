import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { endpoint } from '../mcp/http.mjs'
import { authorize, register, resource, exchange, authenticate, revoke } from '../mcp/oauth.mjs'
import { newGrant, permissions } from '../src/grants.js'
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore, setDoc, getDoc, doc, setLogLevel } from 'firebase/firestore/lite'
import { readFileSync } from 'node:fs'

process.env.MCP_BROKER_SECRET = randomBytes(32).toString('hex')
const redirect = 'https://agent.example.org/callback'
const verifier = randomBytes(40).toString('base64url')
const client = register({ client_name: 'Test agent', redirect_uris: [redirect] })
const params = new URLSearchParams({
  client_id: client.client_id, resource, response_type: 'code', redirect_uri: redirect,
  code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url')
})

test('Remote MCP requires a bearer and returns discovery metadata before opening Firestore', async () => {
  const res = await endpoint('mcp')(new Request(resource, {method:'POST'}))
  assert.equal(res.status, 401)
  assert.match(res.headers.get('www-authenticate'), /oauth-protected-resource\/mcp/)
  const invalid = await endpoint('mcp')(new Request(resource, {headers:{origin:'https://unknown.example'}}))
  assert.equal(invalid.status, 403)
})

test('Authorization requires an exact registered redirect, S256 and the correct resource', () => {
  assert.equal(authorize(params).redirect, redirect)
  for (const [name, value] of Object.entries({ redirect_uri: redirect + '?override=1', client_id: client.client_id + 'x',
    code_challenge_method: 'plain', resource: 'https://other.example/mcp' })) {
    const copy = new URLSearchParams(params)
    copy.set(name, value)
    assert.throws(() => authorize(copy))
  }
  for (const uri of ['javascript:void(0)', 'http://example.org', 'https://example.org/#fragment']) {
    assert.throws(() => register({redirect_uris:[uri]}))
  }
})

test('Delegated OAuth and Streamable HTTP · emulator', { skip: process.env.MO3EN_EMULATORS !== '1' }, async t => {
  setLogLevel('silent')
  async function account(broker) {
    const app = initializeApp({projectId:'demo-mo3en',apiKey:'demo-mo3en'},crypto.randomUUID())
    t.after(() => deleteApp(app))
    const db = getFirestore(app)
    const auth = getAuth(app)
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', {disableWarnings:true})
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
    const email = (broker ? 'broker' : crypto.randomUUID()) + '@example.invalid'
    const password = 'example-only-123'
    if (broker) {
      const localId = readFileSync('firestore.rules','utf8').match(/'((?:mcp_)[a-f0-9]+)'/)[1]
      await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/demo-mo3en/accounts:batchCreate', {
        method:'POST',headers:{authorization:'Bearer owner','Content-Type':'application/json'},
        body:JSON.stringify({users:[{localId,email,rawPassword:password}]})
      })
    }
    const {user} = await (broker ? signInWithEmailAndPassword : createUserWithEmailAndPassword)(auth,email,password)
    return {db,uid:user.uid}
  }
  const {db} = await account(true)
  const alice = await account(false)
  const bob = await account(false)
  const ref = doc(alice.db, 'users', alice.uid, 'features', 'mcp')
  const login = async write => {
    const {id,code,grant} = await newGrant(alice.uid, authorize(params), write)
    await setDoc(ref, permissions({[id]:grant}))
    const fields = new URLSearchParams({code,grant_type:'authorization_code',client_id:client.client_id,redirect_uri:redirect,code_verifier:verifier})
    const wrong = new URLSearchParams(fields)
    wrong.set('code_verifier', 'x'.repeat(48))
    await assert.rejects(exchange(db,wrong),/invalid_grant/)
    const tokens = await exchange(db,fields)
    await assert.rejects(exchange(db,fields),/invalid_grant/)
    return tokens
  }
  const rpc = async (token,method,params) => {
    const res = await endpoint('mcp',async()=>db)(new Request(resource,{
      method:'POST',headers:{'content-type':'application/json',accept:'application/json, text/event-stream',authorization:'Bearer '+token},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
    }))
    assert.equal(res.status,200)
    return res.json()
  }
  const reader = await login(false)
  assert.equal((await rpc(reader.access_token,'tools/list',{})).result.tools.length,2)
  await assert.rejects(setDoc(doc(db,'users',alice.uid,'categories','bad'),{title:'x',kind:'tasks',color:'#ffffff'}))
  await assert.rejects(getDoc(doc(db,'users',bob.uid,'notes','n')))
  await assert.rejects(getDoc(doc(bob.db,'users',alice.uid,'features','mcp')))
  const tokens = await login(true)
  const refresh = new URLSearchParams({client_id:client.client_id,grant_type:'refresh_token',refresh_token:tokens.refresh_token})
  const active = await exchange(db,refresh)
  await assert.rejects(exchange(db,refresh),/invalid_grant/)
  await assert.rejects(authenticate(db,tokens.access_token))
  const call = (name,args) => rpc(active.access_token,'tools/call',{name,arguments:args}).then(x=>{
    assert.equal(x.result.isError,undefined, x.result.content[0].text)
    return JSON.parse(x.result.content[0].text)
  })
  assert.equal((await rpc(active.access_token,'tools/list',{})).result.tools.length,10)
  const category = await call('create_category',{title:'اختبار',kind:'tasks'})
  const task = await call('create_task',{title:'العرض',category:category.id,start:'2027-02-13'})
  await call('set_task_completion',{id:task.id,done:true})
  const folder = await call('create_category',{kind:'notes',title:'السفر'})
  const note = await call('create_note',{title:'رحلة',emoji:'🧳',category:folder.id})
  assert.equal(note.category,folder.id)
  const reminder = await call('create_reminder',{title:'الموعد', start:'2027-02-14'})
  const ids = [task.id,reminder.id]
  await call('update_note',{id:note.id,changes:{linkedIds:ids}})
  const updated = await call('update_note',{id:note.id,changes:{title:'رحلة اليوم'}})
  assert.deepEqual(updated.linkedIds,ids)
  const missing = await rpc(active.access_token,'tools/call',{name:'update_note',arguments:{id:note.id,changes:{linkedIds:['missing']}}})
  assert.equal(missing.result.isError,true)
  await call('update_note',{id:note.id,changes:{linkedIds:[]}})
  assert.equal((await call('list_records',{kind:'tasks',id:task.id})).records[0].done,true)
  assert.equal((await call('list_records',{kind:'notes'})).records[0].title,'رحلة اليوم')
  await revoke(db,new URLSearchParams({token:active.refresh_token}))
  await assert.rejects(authenticate(db,active.access_token))
  await assert.rejects(getDoc(doc(db,'users',alice.uid,'notes',note.id)))
})
