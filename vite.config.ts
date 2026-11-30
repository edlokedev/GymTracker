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

// Nitro plugin that keeps the pre-1.168 server behaviour the app depends on.
// Start 1.168 dropped three things the old bundled adapter did; each one is a
// wire-visible change (checked by scripts/http-parity.ts):
//   1. Relative `fetch('/api/...')` during SSR resolved in-process. Without it
//      the /exercises loader throws and SSR answers 500.
//   2. HEAD on an API or callback path reused the GET handler; it used to 404
//      like every other method without a handler (the routes' `beforeLoad`
//      covers the others). Re-pointing HEAD at an unregistered method gets the
//      same router 404.
//   3. HTML responses carried `charset=UTF-8`, now `utf-8`.
const nitroCompatPlugin = `
export default (nitroApp) => {
  const originalFetch = globalThis.fetch
  const isLocal = (value) => typeof value === 'string' && value.startsWith('/')
  globalThis.fetch = (input, init) => {
    if (isLocal(input)) return nitroApp.localFetch(input, init)
    if (input && typeof input === 'object' && isLocal(input.url)) {
      return nitroApp.localFetch(input.url, init)
    }
    return originalFetch(input, init)
  }
  nitroApp.hooks.hook('request', (event) => {
    const req = event.node.req
    const res = event.node.res
    const url = req.url ?? ''
    if (req.method === 'HEAD' && (url.startsWith('/api/') || url.startsWith('/auth/callback'))) {
      req.method = 'PURGE'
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
            virtual: { '#gymmie/nitro-compat': nitroCompatPlugin },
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
