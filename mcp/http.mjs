import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createPlanner } from './server.mjs'
import { OAuthError, authenticate, authorize, exchange, issuer, metadata, protectedResource, register, revoke } from './oauth.mjs'
import { database } from './backend.mjs'

const challenge = 'Bearer resource_metadata="' + issuer + '/.well-known/oauth-protected-resource/mcp", scope="planner.read planner.write"'
const common = {
  'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, MCP-Protocol-Version, MCP-Session-Id, Last-Event-ID, Accept',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, MCP-Protocol-Version', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS'
}
const allowed = new Set([issuer, 'https://chatgpt.com', 'https://claude.ai', 'https://platform.openai.com'])
const json = (value, status = 200, headers = {}) => Response.json(value, { status, headers })

async function planner(request, connect) {
  const auth = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)
  const denied = () => json({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': challenge })
  if (!auth || !/^mat\.[\w-]{1,128}\.[a-f0-9-]{36}\.[\w-]{43}$/.test(auth[1])) return denied()
  const db = await connect()
  let session
  try { session = await authenticate(db, auth[1]) }
  catch (error) {
    if (error instanceof OAuthError || error.code === 'permission-denied') return denied()
    throw error
  }
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const server = createPlanner({ db, ...session })
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 512 * 1024
  })
  try {
    await server.connect(transport)
    return await transport.handleRequest(request)
  } finally { await server.close() }
}

async function dispatch(route, request, connect) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204 })
  if (route === 'mcp') return planner(request, connect)
  if (route === 'resource') return json(protectedResource)
  if (route === 'metadata') return json(metadata)
  if (request.method !== 'POST') return json({ error: 'invalid_request' }, 405, { Allow: 'POST' })
  if (Number(request.headers.get('content-length')) > 16384) return json({ error: 'invalid_request' }, 413)
  const raw = await request.text()
  if (raw.length > 16384) return json({ error: 'invalid_request' }, 413)
  const type = request.headers.get('content-type')?.split(';')[0].trim()
  if (route === 'register' && type === 'application/json') {
    let body
    try { body = JSON.parse(raw) } catch { throw new OAuthError('invalid_client_metadata') }
    return json(register(body), 201)
  }
  if (type !== 'application/x-www-form-urlencoded') throw new OAuthError('invalid_request')
  const params = new URLSearchParams(raw)
  if (new Set(params.keys()).size !== params.size) throw new OAuthError('invalid_request')
  if (route === 'authorize') return json(authorize(params))
  if (route === 'token') return json(await exchange(await connect(), params))
  if (route === 'revoke') {
    try { await revoke(await connect(), params) } catch (e) { if (!(e instanceof OAuthError)) throw e }
    return new Response(null, { status: 200 })
  }
  return json({ error: 'invalid_request' }, 400)
}

export function endpoint(route, connect = database) {
  return async request => {
    const origin = request.headers.get('origin')
    if (origin && !allowed.has(origin)) return json({ error: 'forbidden_origin' }, 403)
    let response
    try {
      response = await dispatch(route, request, connect)
    } catch (error) {
      if (error instanceof OAuthError) response = json({ error: error.message }, 400)
      else if (error.code === 'permission-denied') response = json({ error: 'invalid_grant' }, 400)
      else {
        console.error('MCP', route, error.code || error.name)
        response = json({ error: 'temporarily_unavailable' }, 503)
      }
    }
    for (const [name, value] of Object.entries(common)) response.headers.set(name, value)
    if (origin) response.headers.set('Access-Control-Allow-Origin', origin)
    return response
  }
}
