const { spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const { createReadStream, createWriteStream } = require('node:fs')
const { mkdir, readFile, rename, rm, stat, writeFile } = require('node:fs/promises')
const { isAbsolute, join, win32 } = require('node:path')
const { Readable, Transform } = require('node:stream')
const { pipeline } = require('node:stream/promises')

const repository = 'upsilun/mo3en'
const releaseURL = `https://api.github.com/repos/${repository}/releases/latest`
const fileLimit = 350 * 1024 * 1024
const prefix = 'https://github.com'
const downloadHosts = new Set(['release-assets.githubusercontent.com', 'objects.githubusercontent.com'])
const skipArgument = '--mo3en-skip-update-once'

function newerVersion(candidate, current) {
  const pattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
  const next = pattern.exec(candidate)?.slice(1).map(Number)
  const previous = pattern.exec(current)?.slice(1).map(Number)
  if (!next || !previous) return false
  const index = next.findIndex((part, i) => part !== previous[i])
  return index !== -1 && next[index] > previous[index]
}

function getReleaseAsset(release, currentVersion) {
  if (release?.draft || release?.prerelease || !/^v\d+\.\d+\.\d+$/.test(release?.tag_name)) return null
  const version = release.tag_name.slice(1)
  if (!newerVersion(version, currentVersion)) return null
  const name = `Mo3en-${version}-windows-x64.exe`
  const url = `${prefix}/${repository}/releases/download/${release.tag_name}/${name}`
  const asset = release.assets?.find(item => item.name === name && item.state === 'uploaded' && item.browser_download_url === url)
  if (!asset || !Number.isInteger(asset.size) || asset.size < 1 || asset.size > fileLimit || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) return null
  return { release, version, url, size: asset.size, sha256: asset.digest.slice(7) }
}

async function verifyFile(path, { size, sha256 }) {
  if ((await stat(path)).size !== size) return false
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex') === sha256
}

async function download(asset, destination) {
  const signal = AbortSignal.timeout(10 * 60_000)
  const initial = await fetch(asset.url, { redirect: 'manual', signal })
  let response = initial
  if ([301, 302, 303, 307, 308].includes(initial.status)) {
    const url = new URL(initial.headers.get('location'), asset.url)
    await initial.body?.cancel()
    if (url.protocol !== 'https:' || url.port || url.username || url.password || !downloadHosts.has(url.hostname)) throw new Error('Invalid update download host')
    response = await fetch(url, { redirect: 'error', signal })
  }
  if (!response.ok || !response.body) throw new Error(`Update download failed (${response.status})`)
  let bytes = 0
  const hash = createHash('sha256')
  const meter = new Transform({
    transform(chunk, encoding, done) {
      bytes += chunk.length
      if (bytes > asset.size) return done(new Error('Invalid update size'))
      hash.update(chunk)
      done(null, chunk)
    }
  })
  await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(destination, { flags: 'wx' }))
  if (bytes !== asset.size || hash.digest('hex') !== asset.sha256) throw new Error('Update failed its integrity check')
}

function createPortableUpdater({ appData, executable, version, log = console.warn }) {
  const identity = createHash('sha256').update(executable.toLowerCase()).digest('hex').slice(0, 24)
  const directory = join(appData, 'updates', identity)
  const manifest = join(directory, 'pending.json')
  const installer = join(directory, 'pending.exe')

  async function getPending() {
    try {
      const asset = getReleaseAsset(JSON.parse(await readFile(manifest, 'utf8')), version)
      if (asset && await verifyFile(installer, asset)) return asset
    } catch (error) {
      if (error.code !== 'ENOENT') log(error)
    }
    return null
  }

  async function check() {
    try {
      const response = await fetch(releaseURL, {
        headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000), redirect: 'error'
      })
      if (!response.ok) return
      const asset = getReleaseAsset(await response.json(), version)
      if (!asset || (await getPending())?.version === asset.version) return
      await mkdir(directory, { recursive: true })
      const partial = join(directory, `download-${process.pid}.tmp`)
      const manifestPartial = `${partial}.json`
      try {
        await download(asset, partial)
        await writeFile(manifestPartial, JSON.stringify(asset.release))
        await rename(partial, installer)
        await rename(manifestPartial, manifest)
      } finally {
        await Promise.all([rm(partial, { force: true }), rm(manifestPartial, { force: true })])
      }
    } catch (error) {
      log(error)
    }
  }

  async function applyPending() {
    if (process.argv.includes(skipArgument)) return false
    const asset = await getPending()
    if (!asset) return false
    try {
      const systemRoot = process.env.SystemRoot
      if (!systemRoot || !win32.isAbsolute(systemRoot)) return false
      const powershell = win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
      const script = await readFile(join(__dirname, 'apply-update.ps1'), 'utf8')
      const data = Buffer.from(JSON.stringify({ executable, installer, manifest, sha256: asset.sha256, pid: process.pid, skipArgument })).toString('base64')
      const command = `$data = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${data}')) | ConvertFrom-Json\n${script}`
      const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']
      })
      const ready = await new Promise(resolve => {
        const timeout = setTimeout(() => {
          child.kill()
          resolve(false)
        }, 5_000)
        const finish = result => {
          clearTimeout(timeout)
          resolve(result)
        }
        child.once('error', () => finish(false))
        child.once('exit', () => finish(false))
        child.stdout.once('data', chunk => finish(chunk.toString().trim() === 'ready'))
      })
      child.stdout.destroy()
      child.unref()
      return ready
    } catch (error) {
      log(error)
      return false
    }
  }

  return { check, applyPending }
}

function portableExecutable(path) {
  return process.platform === 'win32' && process.arch === 'x64' && typeof path === 'string' && isAbsolute(path) && /\.exe$/i.test(path)
}

module.exports = { createPortableUpdater, getReleaseAsset, newerVersion, portableExecutable, verifyFile }
