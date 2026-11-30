// @vitest-environment node
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'

// Calls the built Vercel function directly, the way Vercel does for a request
// the edge routes let through. Needs `SERVER_PRESET=vercel bun run build`
// first; skipped (with this reason) when there is no build output.
// Production (prod-capture.txt): a missing asset is the app's HTML 404, and
// `max-age=0, must-revalidate` is what Vercel adds when the function sets no
// Cache-Control. `immutable` must come only from the hit-phase route in
// .vercel/output/config.json, never from the function.
const entry = resolve(process.cwd(), '.vercel/output/functions/__server.func/index.mjs')
const built = existsSync(entry)

describe.skipIf(!built)('built Vercel function: missing assets', () => {
  let fn: { fetch: (req: Request) => Promise<Response> }

  beforeAll(async () => {
    process.env.SUPABASE_URL ??= 'http://127.0.0.1:1'
    process.env.SUPABASE_PUBLISHABLE_KEY ??= 'dummy'
    fn = (await import(/* @vite-ignore */ pathToFileURL(entry).href)).default
  })

  it.each(['/assets/does-not-exist.js', '/assets', '/assets/'])(
    'GET %s is the app 404 page and sets no Cache-Control',
    async (path) => {
      const res = await fn.fetch(new Request(`http://localhost${path}`, { redirect: 'manual' }))
      expect(res.status).toBe(404)
      expect(res.headers.get('content-type')).toBe('text/html; charset=UTF-8')
      expect(res.headers.get('cache-control')).toBeNull()
      expect(await res.text()).toContain('Not Found')
    },
  )
})
