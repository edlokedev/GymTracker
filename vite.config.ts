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
// Still required on Vite 8 (Oxc): without it a build with NODE_ENV=development
// exported ships `jsxDEV` and the devtools. It also replaces the old
// `esbuild.jsxDev: false` override, which Vite 8 ignores.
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
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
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
const nodeRuntime = `nodejs${nodeMajor}.x` as string

const httpMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'ANY']

// Blanks comments and string contents (same length) so braces, commas and
// method names inside them are never read as code.
function maskNonCode(source: string): string {
  let out = ''
  let i = 0
  while (i < source.length) {
    const next = source.slice(i, i + 2)
    if (next === '//' || next === '/*') {
      const close = next === '//' ? '\n' : '*/'
      const found = source.indexOf(close, i + 2)
      const stop = found === -1 ? source.length : found + (next === '//' ? 0 : 2)
      out += source.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
    } else if (source[i] === "'" || source[i] === '"' || source[i] === '`') {
      const quote = source[i]
      let j = i + 1
      while (j < source.length && source[j] !== quote) j += source[j] === '\\' ? 2 : 1
      out += quote + ' '.repeat(Math.max(0, j - i - 1)) + quote
      i = j + 1
    } else out += source[i++]
  }
  return out
}

// Method keys of the `handlers: { ... }` object literal in a route file.
// Fails closed: anything that is not a plain object literal with known method
// keys throws, so the build stops instead of the plugin guessing.
export function parseHandlerMethods(source: string, file: string): string[] {
  const code = maskNonCode(source)
  const found = code.search(/\bhandlers\s*:\s*\{/)
  if (found === -1) throw new Error(`${file}: no \`handlers: {\` object literal found`)
  const open = code.indexOf('{', found)
  const methods: string[] = []
  const take = (from: number, to: number) => {
    const entry = code.slice(from, to).trim()
    if (!entry) return
    const key = /^([A-Za-z_$][\w$]*)\s*(?::|$)/.exec(entry)?.[1]
    if (!key || !httpMethods.includes(key)) {
      throw new Error(`${file}: cannot read handler entry "${entry.slice(0, 40)}"`)
    }
    methods.push(key)
  }
  let depth = 0
  let entryStart = open + 1
  for (let i = open; i < code.length; i++) {
    const char = code[i]
    if (char === '{' || char === '(' || char === '[') depth++
    else if (char === '}' || char === ')' || char === ']') {
      depth--
      if (depth === 0) {
        take(entryStart, i)
        if (methods.length === 0) throw new Error(`${file}: \`handlers\` registers no methods`)
        return methods
      }
    } else if (char === ',' && depth === 1) {
      take(entryStart, i)
      entryStart = i + 1
    }
  }
  throw new Error(`${file}: unbalanced braces in \`handlers\``)
}

// Methods each server route registers, read from the route files so the
// Nitro plugin below knows which requests have a handler. tests/routes pins
// this map to the handlers Start actually registers.
export function readServerRoutes(): Record<string, string[]> {
  const dir = resolve(process.cwd(), 'src/routes')
  const routes: Record<string, string[]> = {}
  for (const file of readdirSync(dir)) {
    if (!/^(api\..+|auth\.callback)\.tsx?$/.test(file) || file.includes('.test.')) continue
    const path = `/${file
      .replace(/\.tsx?$/, '')
      .split('.')
      .join('/')}`
    routes[path] = parseHandlerMethods(
      readFileSync(resolve(dir, file), 'utf8'),
      `src/routes/${file}`,
    )
  }
  return routes
}

// Nitro plugin that keeps the pre-1.168 server behaviour the app depends on.
// Start 1.168+ dropped what the old bundled adapter did; each one is wire-
// visible (checked by scripts/http-parity.ts). It wraps `nitroApp.fetch`, so
// it works on plain Requests under h3 v2 and needs nothing from h3 internals:
//   1. Relative `fetch('/api/...')` during SSR resolves in-process. Without it
//      the /exercises loader throws and SSR answers 500.
//   2. A request to an API or callback route without a matching handler 404s.
//      Start answers HEAD from the GET handler, matches paths case-insensitively
//      and redirects a trailing slash (307) or a leading `//` (308). Such
//      requests are re-pointed at the unregistered method PURGE, on the
//      cleaned path, which gets the router 404 (the routes' `beforeLoad` throws
//      notFound). The path is matched after decoding, collapsing slashes and
//      resolving dot segments. A served request with a leading `//` only has
//      the slashes collapsed (the old adapter did; Start 308s).
//   3. HTML responses carry `charset=UTF-8`, not `utf-8`.
// Dropped from the Nitro v2 version: the `event.node` / `event._path` request
// patching and the `res.setHeader` wrapper, which h3 v2 no longer has.
export const nitroCompatPlugin = (serverRoutes: Record<string, string[]>) => `
const serverRoutes = ${JSON.stringify(serverRoutes)}

function canonicalPath(pathname) {
  let decoded = pathname
  try {
    decoded = decodeURIComponent(pathname)
  } catch {}
  const parts = []
  for (const part of decoded.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  return '/' + parts.join('/')
}

function rewrite(request) {
  const url = new URL(request.url)
  const canonical = canonicalPath(url.pathname)
  const registered = serverRoutes[canonical.toLowerCase()]
  if (!registered) {
    // The old server answered a trailing slash on /assets with the app 404.
    if (!/^\\/assets(\\/|$)/.test(canonical) || !/\\/$/.test(url.pathname)) return request
    url.pathname = url.pathname.replace(/\\/+$/, '') || '/'
    return new Request(url, { method: 'PURGE', headers: request.headers, signal: request.signal })
  }
  const served =
    canonical === canonical.toLowerCase() &&
    (registered.includes('ANY') || registered.includes(request.method))
  const leading = url.pathname.startsWith('//')
  if (served && !leading) return request
  const path = url.pathname.replace(/^\\/+/, '/')
  url.pathname = served ? path : path.replace(/\\/+$/, '') || '/'
  const init = { method: served ? request.method : 'PURGE', headers: request.headers, signal: request.signal }
  if (served && request.body) {
    init.body = request.body
    init.duplex = 'half'
  }
  return new Request(url, init)
}

function restoreCharset(response) {
  if (response.headers.get('content-type') !== 'text/html; charset=utf-8') return response
  try {
    response.headers.set('content-type', 'text/html; charset=UTF-8')
    return response
  } catch {}
  const headers = new Headers(response.headers)
  headers.set('content-type', 'text/html; charset=UTF-8')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

export default (nitroApp) => {
  const handle = nitroApp.fetch
  const dispatch = async (request) => restoreCharset(await handle(rewrite(request)))
  nitroApp.fetch = dispatch
  const originalFetch = globalThis.fetch
  globalThis.fetch = (input, init) =>
    typeof input === 'string' && input.startsWith('/')
      ? dispatch(new Request(new URL(input, 'http://localhost'), init))
      : originalFetch(input, init)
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
    // Nitro 3 (RC, pinned exact). Skipped under
    // Vitest, which only needs the Start plugin.
    ...(process.env.VITEST
      ? []
      : [
          nitro({
            ...(serverTarget ? { preset: serverTarget } : {}),
            // Production serves a missing /assets file as the app's 404 page, and
            // only the hit-phase route in scripts/patch-vercel-cache.js adds
            // `immutable`. Nitro 3 bakes both a preset cache header and a
            // static-missing 404 into the function itself: drop the header and
            // let missing assets fall through to the app.
            routeRules: { '/assets/**': { headers: false } },
            modules: [
              {
                name: 'gymmie-assets-fallthrough',
                setup(nitro) {
                  nitro.hooks.hook('vite:compile:before', () => {
                    for (const asset of nitro.options.publicAssets) {
                      if (asset.baseURL === '/assets') asset.fallthrough = true
                    }
                    nitro.routing.sync()
                  })
                },
              },
            ],
            plugins: ['#gymmie/nitro-compat'],
            virtual: { '#gymmie/nitro-compat': nitroCompatPlugin(readServerRoutes()) },
            // Deterministic function runtime: the Vercel preset otherwise takes
            // the build machine's Node. Tied to engines.node.
            vercel: { functions: { runtime: nodeRuntime } },
          }),
        ]),
    viteReact(),
  ],
  environments: {
    client: {
      build: {
        // Vite 7 moved the default build target to 'baseline-widely-available'.
        // Pin Vite 6's effective default (its 'modules' target) so the browser
        // floor does not move. Client only: the server runs on Node, not a
        // browser.
        target: ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'],
        // Server route files now live in the client route tree, and a bare
        // handler helper there reads `env`. The helpers are tree-shaken, but
        // Rolldown keeps the unused module's top-level dev warning, which
        // drags the server key names into the client bundle. The module has
        // no effect the client needs, so drop it when nothing uses it.
        rolldownOptions: {
          treeshake: {
            moduleSideEffects: [{ test: /[\\/]src[\\/]lib[\\/]env\.ts$/, sideEffects: false }],
          },
        },
      },
    },
  },
  // Bundle dependencies during SSR to ensure consistent ESM/CJS interop
  // and allow Vite to resolve extensionless imports in these packages
  ssr: {
    noExternal: ['rrule', 'tslib'],
  },
  // Starting jsdom for every file took over half of the suite's time, so only
  // component tests (*.test.tsx) get it. A *.test.ts file that needs a DOM opts
  // in with a `// @vitest-environment jsdom` first line.
  test: {
    projects: [
      { test: { name: 'node', environment: 'node', include: ['**/*.{test,spec}.{js,mjs,ts}'] } },
      {
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['**/*.{test,spec}.tsx'],
          setupFiles: ['./src/test/setup.ts'],
        },
      },
    ],
  },
})
