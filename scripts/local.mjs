import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const dataDir = '.firebase-local'
const importData = existsSync(`${dataDir}/firebase-export-metadata.json`) ? ` --import ${dataDir}` : ''
const firebase = 'npm exec --yes --package=firebase-tools@15.38.1 -- firebase'
const emulators = `emulators:exec --only auth,firestore --project demo-mo3en --export-on-exit ${dataDir}${importData}`
const vite = 'vite --host 127.0.0.1 --port 5173 --strictPort --mode emulators'
const runner = spawn(`${firebase} ${emulators} "${vite}"`, { shell: true, stdio: 'inherit' })

runner.on('exit', code => { process.exitCode = code ?? 0 })
runner.on('error', error => {
  console.error(error.message)
  process.exitCode = 1
})
