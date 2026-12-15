import preact from '@preact/preset-vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const SERVICE_WORKER = 'sw.js'

/** Every file under a folder, as paths relative to it with forward slashes. */
const filesUnder = (folder: string): readonly string[] =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((path) => join(folder, path))
    .filter((path) => statSync(path).isFile())
    .map((path) => relative(folder, path).split(sep).join('/'))

/*
  Builds src/sw/serviceWorker.ts into sw.js, at the root of the site, and
  prepends the list of files to keep offline: every file of the bundle and of
  public/, with a version that changes with their content. Build only: in dev
  there is no service worker (src/adapters/pwa/serviceWorker.ts).
*/
const serviceWorker = (): Plugin => {
  let publicDir = ''
  return {
    name: 'stemloom:service-worker',
    apply: 'build',
    configResolved: (config) => {
      publicDir = config.publicDir
    },
    buildStart() {
      this.emitFile({ type: 'chunk', id: 'src/sw/serviceWorker.ts', fileName: SERVICE_WORKER })
    },
    // After Vite's own HTML plugin, which adds index.html to the bundle.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const worker = bundle[SERVICE_WORKER]
        if (worker?.type !== 'chunk') return this.error(`${SERVICE_WORKER} is missing from the bundle`)
        const hash = createHash('sha256')
        const built = Object.values(bundle)
          .filter((item) => item.fileName !== SERVICE_WORKER && !item.fileName.endsWith('.map'))
          .map((item) => {
            hash.update(item.fileName).update(item.type === 'chunk' ? item.code : item.source)
            return item.fileName
          })
        const copied = publicDir === '' ? [] : filesUnder(publicDir)
        copied.forEach((path) => hash.update(path).update(readFileSync(join(publicDir, path))))
        const build = { version: hash.digest('hex').slice(0, 12), files: [...built, ...copied].sort() }
        worker.code = `const BUILD = ${JSON.stringify(build)};\n${worker.code}`
      },
    },
  }
}

// Served from GitHub Pages under /stemloom/.
export default defineConfig({
  base: '/stemloom/',
  plugins: [preact(), serviceWorker()],
  build: {
    target: 'es2024',
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
