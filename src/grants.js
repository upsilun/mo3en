export function permissions(connections) {
  let readUntil = 0
  let writeUntil = 0
  for (const grant of Object.values(connections)) {
    readUntil = Math.max(readUntil, grant.expires)
    if (grant.scope === 'planner.read planner.write') writeUntil = Math.max(writeUntil, grant.expires)
  }
  return { connections, readUntil, writeUntil }
}

export function recent(connections = {}) {
  const now = Date.now()
  return Object.fromEntries(Object.entries(connections).filter(([, item]) =>
    item.expires > now && (!item.code || item.created + 300000 > now)))
}

export function callbackFor(request, code) {
  const url = new URL(request.redirect)
  if (request.state) url.searchParams.set('state', request.state)
  url.searchParams.set('iss', 'https://mo3en.app')
  if (code) url.searchParams.set('code', code)
  else url.searchParams.set('error', 'access_denied')
  return url.href
}

export async function newGrant(uid, request, write) {
  const base64 = data => btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
  const id = crypto.randomUUID()
  const code = 'mac.' + uid + '.' + id + '.' + base64(crypto.getRandomValues(new Uint8Array(32)))
  const created = Date.now()
  const grant = {
    name: request.name, client: request.client, challenge: request.challenge, redirect: request.redirect,
    code: base64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))),
    scope: write && request.scope.includes('planner.write') ? 'planner.read planner.write' : 'planner.read',
    created, expires: created + 90 * 86400000
  }
  return { id, grant, code }
}
