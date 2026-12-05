import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import updates from '../desktop/updates.cjs'

const contents = Buffer.from('update')
const sha256 = createHash('sha256').update(contents).digest('hex')
const name = 'Mo3en-1.10.0-windows-x64.exe'
const asset = {
  name, state: 'uploaded', size: contents.length, digest: `sha256:${sha256}`,
  browser_download_url: `https://github.com/upsilun/mo3en/releases/download/v1.10.0/${name}`
}
const release = { tag_name: 'v1.10.0', draft: false, prerelease: false, assets: [asset] }

test('portable updates require a newer stable release with the expected asset and checksum', () => {
  const { getReleaseAsset } = updates
  assert.equal(getReleaseAsset(release, '1.9.9').version, '1.10.0')
  assert.equal(getReleaseAsset(release, '1.10.0'), null)
  assert.equal(getReleaseAsset(release, '2.0.0'), null)
  assert.equal(getReleaseAsset({ ...release, prerelease: true }, '1.9.9'), null)
  assert.equal(getReleaseAsset({ ...release, assets: [{ ...asset, digest: null }] }, '1.9.9'), null)
  assert.equal(getReleaseAsset({ ...release, assets: [{ ...asset, browser_download_url: 'https://example.org/update.exe' }] }, '1.9.9'), null)
})

test('a staged file must match both the released size and SHA-256', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mo3en-update-'))
  const path = join(directory, 'pending.exe')
  try {
    await writeFile(path, contents)
    assert.equal(await updates.verifyFile(path, { size: contents.length, sha256 }), true)
    await writeFile(path, 'tamper')
    assert.equal(await updates.verifyFile(path, { size: contents.length, sha256 }), false)
    assert.equal(await updates.verifyFile(path, { size: contents.length + 1, sha256 }), false)
  } finally {
    await rm(path, { force: true })
    await rmdir(directory)
  }
})
