import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { permissions } from '../src/grants.js'
import { doc, getDoc, runTransaction } from 'firebase/firestore/lite'

export const issuer = 'https://mo3en.app'
export const resource = issuer + '/mcp'
export const scopes = ['planner.read', 'planner.write']
const digest = text => createHash('sha256').update(text).digest('base64url')
const random = () => randomBytes(32).toString('base64url')
const accessTTL = 3600
const scope = scopes.join(' ')
const challenge = /^[A-Za-z0-9_-]{43}$/
export class OAuthError extends Error {}
function requireValid(ok, error = 'invalid_request') {
  if (!ok) throw new OAuthError(error)
}
export const metadata = {
  issuer, authorization_endpoint: issuer + '/connect', token_endpoint: issuer + '/api/token',
  registration_endpoint: issuer + '/api/register', revocation_endpoint: issuer + '/api/revoke',
  token_endpoint_auth_methods_supported: ['none'], revocation_endpoint_auth_methods_supported: ['none'],
  response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'], scopes_supported: scopes,
  authorization_response_iss_parameter_supported: true
}
export const protectedResource = {
  resource, authorization_servers: [issuer], scopes_supported: scopes, bearer_methods_supported: ['header'],
  resource_documentation: issuer + '/#mcp'
}

function validRedirect(value) {
  try {
    const url = new URL(value)
    return !url.username && !url.password && !value.includes('#') && !/[\\\s]/.test(value)
      && (url.protocol === 'https:' || (url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)))
      && !['code', 'state', 'iss', 'error'].some(key => url.searchParams.has(key))
  } catch { return false }
}
const registration = z.object({
  client_name: z.string().trim().max(100).optional(),
  redirect_uris: z.array(z.string().max(1024).refine(validRedirect)).min(1).max(8),
  token_endpoint_auth_method: z.literal('none').optional()
})
function sign(data) {
  const key = process.env.MCP_BROKER_SECRET
  if (!key || key.length < 40) throw new Error('Not configured')
  return createHmac('sha256', key).update('mo3en:registration:v1:' + data).digest('base64url')
}
// Bind the registered callback list to the client ID without public database writes.
export function register(input) {
  const parsed = registration.safeParse(input)
  requireValid(parsed.success, 'invalid_client_metadata')
  const data = Buffer.from(JSON.stringify({ ...parsed.data, nonce: random() })).toString('base64url')
  requireValid(data.length <= 3000, 'invalid_client_metadata')
  return { ...parsed.data, client_id: data + '.' + sign(data), token_endpoint_auth_method: 'none',
    grant_types: metadata.grant_types_supported, response_types: ['code'], scope }
}
function validateResource(params) {
  requireValid(!params.has('resource') || (params.getAll('resource').length === 1 && params.get('resource') === resource), 'invalid_target')
}
function validateScopes(value) {
  const selected = value ? value.trim().split(/\s+/) : scopes
  requireValid(selected.every(s => scopes.includes(s) || s === 'offline_access'), 'invalid_scope')
  requireValid(selected.includes('planner.read'), 'invalid_scope')
  return scopes.filter(s => selected.includes(s)).join(' ')
}
export function authorize(params) {
  validateResource(params)
  const id = params.get('client_id') || ''
  const [data, signature] = id.split('.')
  requireValid(id.length <= 3100 && id.split('.').length === 2 && challenge.test(signature)
    && timingSafeEqual(Buffer.from(sign(data)), Buffer.from(signature)), 'invalid_client')
  const client = JSON.parse(Buffer.from(data, 'base64url').toString())
  const redirect = params.get('redirect_uri')
  requireValid(client.redirect_uris.includes(redirect) && validRedirect(redirect))
  requireValid(params.get('response_type') === 'code' && params.get('code_challenge_method') === 'S256'
    && challenge.test(params.get('code_challenge')))
  const state = params.get('state') || ''
  requireValid(state.length <= 2048)
  return { client: digest(id), name: client.client_name || new URL(redirect).hostname, redirect,
    scope: validateScopes(params.get('scope')), challenge: params.get('code_challenge'), state }
}

function parseToken(token, type) {
  const [prefix, uid, id, secret, extra] = (token || '').split('.')
  requireValid(prefix === type && /^[A-Za-z0-9_-]{1,128}$/.test(uid || '') && /^[a-f0-9-]{36}$/.test(id || '')
    && challenge.test(secret) && extra === undefined, 'invalid_grant')
  return { uid, id }
}
const grants = (db, uid) => doc(db, 'users', uid, 'features', 'mcp')
export async function authenticate(db, token) {
  const { uid, id } = parseToken(token, 'mat')
  const grant = (await getDoc(grants(db, uid))).data()?.connections?.[id]
  requireValid(grant?.access === digest(token) && grant.accessUntil > Date.now() && grant.expires > Date.now(), 'invalid_token')
  return { uid, writable: grant.scope.split(' ').includes('planner.write') }
}
export async function exchange(db, params) {
  validateResource(params)
  const type = params.get('grant_type')
  const refresh = type === 'refresh_token'
  requireValid(refresh || type === 'authorization_code', 'unsupported_grant_type')
  const token = params.get(refresh ? 'refresh_token' : 'code')
  const { uid, id } = parseToken(token, refresh ? 'mrt' : 'mac')
  const ref = grants(db, uid)
  const client = digest(params.get('client_id') || '')
  const accessToken = 'mat.' + uid + '.' + id + '.' + random()
  const refreshToken = 'mrt.' + uid + '.' + id + '.' + random()
  return runTransaction(db, async tx => {
    const entry = (await tx.get(ref)).data()?.connections?.[id]
    const now = Date.now()
    requireValid(entry?.client === client && entry.expires > now, 'invalid_grant')
    if (refresh) {
      requireValid(entry.refresh === digest(token), 'invalid_grant')
      if (params.has('scope')) requireValid(validateScopes(params.get('scope')) === entry.scope, 'invalid_scope')
    } else {
      const verifier = params.get('code_verifier') || ''
      requireValid(entry.code === digest(token) && entry.created > now - 300000
        && entry.redirect === params.get('redirect_uri') && /^[A-Za-z0-9._~-]{43,128}$/.test(verifier)
        && digest(verifier) === entry.challenge, 'invalid_grant')
    }
    const accessUntil = Math.min(entry.expires, now + accessTTL * 1000)
    const { name, redirect, scope, created, expires } = entry
    tx.update(ref, { ['connections.' + id]: { name, redirect, scope, created, expires, client,
      access: digest(accessToken), accessUntil, refresh: digest(refreshToken) } })
    return { access_token: accessToken, refresh_token: refreshToken, token_type: 'Bearer',
      expires_in: Math.floor((accessUntil - now) / 1000), scope }
  })
}
export async function revoke(db, params) {
  const token = params.get('token') || ''
  const { uid, id } = parseToken(token, token.startsWith('mat.') ? 'mat' : 'mrt')
  const ref = grants(db, uid)
  await runTransaction(db, async tx => {
    const connections = (await tx.get(ref)).data()?.connections
    const entry = connections?.[id]
    if (!entry || ![entry.refresh, entry.access].includes(digest(token))) return
    if (params.has('client_id') && entry.client !== digest(params.get('client_id'))) return
    delete connections[id]
    tx.update(ref, permissions(connections))
  })
}
