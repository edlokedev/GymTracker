// Force NODE_ENV=production for production builds. Two reasons this must
// happen *before* the imports below resolve:
//
//   1. `@vitejs/plugin-react` captures `process.env.NODE_ENV` at module-
//      import time to pick between the production (`jsx`) and development
//      (`jsxDEV`) JSX runtime. The wrong runtime ships source filenames,
//      line numbers, and a heavier transform into the production bundle.
//   2. The user's local shell may have `NODE_ENV=development` exported
//      globally; that wins over Vite's own default unless we override it
//      explicitly for build invocations.
//
// `process.argv` is inspected directly because it's reliably present under
// both `npm`/`bun run build` and a bare `vite build` call, while
// `npm_lifecycle_event` is not always set when bun delegates to vite.
const isBuildCommand = process.argv.some((arg) => arg === 'build')
if (isBuildCommand) {
  process.env.NODE_ENV = 'production'
}

import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import { nitroV2Plugin } from '@tanstack/nitro-v2-vite-plugin'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import viteTsConfigPaths from 'vite-tsconfig-paths'
// Vitest's `defineConfig` so the `test` block typechecks alongside Vite's
// own options.
import { defineConfig } from 'vitest/config'

// Server preset for the Nitro build.
// Set SERVER_PRESET=vercel on Vercel to produce `.vercel/output`.
// Local builds keep the default (node-server) when the var is unset.
const serverTarget = process.env.SERVER_PRESET as
  | 'vercel'
  | 'node-server'
  | 'bun'
  | 'cloudflare-pages'
  | 'netlify'
  | undefined

const nodeMajor = JSON.parse(
  readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'),
).engines.node.split('.')[0]
const nodeRuntime = `nodejs${nodeMajor}.x` as 'nodejs22.x'

// Methods each server route registers, read from the route files so the
// Nitro plugin below knows which requests have a handler. The registration
// test and scripts/http-parity.ts pin the same facts independently.
function readServerRoutes(): Record<string, string[]> {
  const dir = resolve(process.cwd(), 'src/routes')
  const routes: Record<string, string[]> = {}
  for (const file of readdirSync(dir)) {
    if (!/^(api\..+|auth\.callback)\.tsx?$/.test(file) || file.includes('.test.')) continue
    const path = `/${file
      .replace(/\.tsx?$/, '')
      .split('.')
      .join('/')}`
    const source = readFileSync(resolve(dir, file), 'utf8')
    const methods = [...source.matchAll(/^\s+(GET|POST|PUT|PATCH|DELETE|ANY):/gm)].map((m) => m[1])
    if (methods.length === 0) throw new Error(`no server handlers found in src/routes/${file}`)
    routes[path] = methods
  }
  return routes
}

// Nitro plugin that keeps the pre-1.168 server behaviour the app depends on.
// Start 1.168 dropped three things the old bundled adapter did; each one is a
// wire-visible change (checked by scripts/http-parity.ts):
//   1. Relative `fetch('/api/...')` during SSR resolved in-process. Without it
//      the /exercises loader throws and SSR answers 500.
//   2. A request to an API or callback route without a matching handler 404ed.
//      Now HEAD reuses the GET handler, paths match case-insensitively, and a
//      trailing slash redirects (307). Such requests are re-pointed at the
//      unregistered method PURGE, on the canonical path, which gets the router
//      404 (the routes' `beforeLoad` throws notFound). The path is matched
//      after decoding, collapsing slashes and resolving dot segments.
//   3. HTML responses carried `charset=UTF-8`, now `utf-8`.
const nitroCompatPlugin = (serverRoutes: Record<string, string[]>) => `
const serverRoutes = ${JSON.stringify(serverRoutes)}

function canonicalPath(rawUrl) {
  const raw = rawUrl.split('?')[0].split('#')[0]
  let decoded = raw
  try {
    decoded = decodeURIComponent(raw)
  } catch {}
  const parts = []
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return '/' + parts.join('/')
}

export default (nitroApp) => {
  const originalFetch = globalThis.fetch
  const isLocal = (value) => typeof value === 'string' && value.startsWith('/')
  globalThis.fetch = (input, init) =>
    isLocal(input) ? nitroApp.localFetch(input, init) : originalFetch(input, init)
  nitroApp.hooks.hook('request', (event) => {
    const req = event.node.req
    const res = event.node.res
    const url = req.url ?? '/'
    const canonical = canonicalPath(url)
    const registered = serverRoutes[canonical.toLowerCase()]
    if (registered && (canonical !== canonical.toLowerCase() || !registered.includes(req.method))) {
      req.method = 'PURGE'
      const cut = url.search(/[?#]/)
      const path = cut === -1 ? url : url.slice(0, cut)
      if (path.length > 1 && path.endsWith('/')) {
        let end = path.length
        while (end > 1 && path[end - 1] === '/') end--
        req.url = path.slice(0, end) + (cut === -1 ? '' : url.slice(cut))
        req.originalUrl = req.url
        event._path = req.url
      }
    }
    // h3 copies the web Response headers through res.setHeader.
    const setHeader = res.setHeader.bind(res)
    res.setHeader = (name, value) =>
      setHeader(
        name,
        name.toLowerCase() === 'content-type' && value === 'text/html; charset=utf-8'
          ? 'text/html; charset=UTF-8'
          : value,
      )
  })
}
`

export default defineConfig({
  plugins: [
    // path aliases from tsconfig
    viteTsConfigPaths({
      projects: ['./tsconfig.json'],
    }),
    tailwindcss(),
    tanstackStart({
      // Colocated *.test.ts(x) under src/routes are unit tests, not routes.
      router: { routeFileIgnorePattern: '\\.test\\.' },
    }),
    // Nitro v2 engine, same as the pre-1.168 bundled adapter. Skipped under
    // Vitest, which only needs the Start plugin.
    ...(process.env.VITEST
      ? []
      : [
          nitroV2Plugin({
            ...(serverTarget ? { preset: serverTarget } : {}),
            plugins: ['#gymmie/nitro-compat'],
            virtual: { '#gymmie/nitro-compat': nitroCompatPlugin(readServerRoutes()) },
            // Deterministic function runtime: the Vercel preset otherwise takes
            // the build machine's Node. Tied to engines.node.
            vercel: { functions: { runtime: nodeRuntime } },
          }),
        ]),
    viteReact(),
  ],
  // Vite 7 moved the default build target to 'baseline-widely-available'.
  // Pin Vite 6's effective default (its 'modules' target) so the browser
  // floor does not move. Client only: the Nitro v2 adapter forwards the SSR
  // target to its own esbuild pass, which cannot lower destructuring to this
  // list, and the server runs on Node, not a browser.
  environments: {
    client: {
      build: {
        target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
      },
    },
  },
  // Bundle dependencies during SSR to ensure consistent ESM/CJS interop
  // and allow Vite to resolve extensionless imports in these packages
  ssr: {
    noExternal: ['rrule', 'tslib'],
  },
  // Force the production JSX runtime for builds only. Vite already defaults
  // `esbuild.jsxDev` to `!isProduction`, but something in this pipeline
  // (likely the TanStack Start Nitro layer) was leaving the dev runtime on
  // in production builds — `jsxDEV(...)` calls plus source-filename/line
  // debug args were leaking into the client bundle. Pinning it during
  // `vite build` strips ~300KB. Dev mode keeps the default (jsxDev: true)
  // so React stack traces in the browser still point at source lines.
  esbuild: isBuildCommand ? { jsxDev: false } : {},
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
