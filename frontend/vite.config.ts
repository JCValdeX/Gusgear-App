import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { CURRENT_VERSION } from './src/versions.ts'

const { version } = CURRENT_VERSION
const packageVersion = JSON.parse(readFileSync('package.json', 'utf8')).version
if (packageVersion !== version) {
  throw new Error(`package.json dice ${packageVersion} y src/versions.ts dice ${version}`)
}
// Cambia en cada compilación, aunque la versión sea la misma: así la app sabe que hay algo
// nuevo publicado.
const build = `${version}+${new Date().toISOString()}`

/** Deja /version.json junto a la página: la app abierta lo consulta para saber si hay otra. */
function versionFile(): Plugin {
  return {
    name: 'gusgear-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version, build }),
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), versionFile()],
  define: { __APP_BUILD__: JSON.stringify(build) },
  server: {
    port: 5173,
    strictPort: true,
    // La app y la API comparten dirección para que la cookie de sesión funcione.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
