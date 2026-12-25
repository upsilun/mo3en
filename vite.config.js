import { defineConfig, loadEnv } from 'vite'
import { resolve } from 'node:path'
import orbit from './api/orbit.js'
import comets from './api/comets.js'

export default defineConfig(({ command, mode }) => {
  const required = ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID'].map(key => `VITE_FIREBASE_${key}`)
  const values = loadEnv(mode, process.cwd(), 'VITE_FIREBASE_')
  const missing = required.filter(key => !values[key]?.trim())
  if ((command === 'build' || mode !== 'emulators') && missing.length) {
    throw new Error(`Missing Firebase configuration: ${missing.join(', ')}. See .env.example and README.md.`)
  }
  return {
    base: './',
    worker: {
      format: 'es',
      // Only the JavaScript SGP4 functions are needed. Skip the optional Node/WASM runtime.
      rollupOptions: { treeshake: { moduleSideEffects: id => !id.includes('/satellite.js/') } }
    },
    plugins: [{
      name: 'dev-orbit',
      configureServer(server) {
        for (const [path,handler] of Object.entries({orbit,comets})) server.middlewares.use('/api/'+path, async (req, res) => {
          const response = await handler.fetch(req)
          res.writeHead(response.status, Object.fromEntries(response.headers))
          res.end(await response.text())
        })
      }
    }],
    optimizeDeps: { include: ['satellite.js', 'marked', 'dompurify', '@tiptap/core', '@tiptap/starter-kit', '@tiptap/markdown', '@tiptap/extension-list'] },
    build: {
      rollupOptions: {
        input: { home: resolve(import.meta.dirname, 'index.html'), app: resolve(import.meta.dirname, 'app.html'), connect: resolve(import.meta.dirname, 'connect.html') }
      }
    },
    server: {
      watch: { ignored: ['**/release/**', '**/.firebase-local/**'] },
      proxy: {
        '/_mo3en/prayers': {
          target: 'https://api.aladhan.com',
          changeOrigin: true,
          rewrite: path => path.replace('/_mo3en/prayers', '/v1/timings')
        },
        '/_mo3en/weather': {
          target: 'https://api.open-meteo.com',
          changeOrigin: true,
          rewrite: path => path.replace('/_mo3en/weather', '/v1/forecast')
        }
      }
    }
  }
})
