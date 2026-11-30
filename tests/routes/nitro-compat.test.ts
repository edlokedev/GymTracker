// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
// Importing the generated tree is what assigns each route its id and path.
import '../../src/routeTree.gen'
import { nitroCompatPlugin, parseHandlerMethods, readServerRoutes } from '../../vite.config'

type RouteModule = {
  Route: { options: { id?: string; server?: { handlers?: Record<string, unknown> } } }
}

// The Nitro plugin in vite.config.ts decides which requests have a handler
// from a map read out of the route sources at config time. These tests pin
// that map to the handlers Start actually registers, so the two cannot drift.
describe('server route map read at config time', () => {
  const modules = import.meta.glob<RouteModule>(
    ['../../src/routes/api.*.ts', '../../src/routes/auth.callback.tsx', '!../../src/routes/*.test.*'],
    { eager: true },
  )

  it('covers all 17 server route modules', () => {
    expect(Object.keys(modules)).toHaveLength(17)
    expect(Object.keys(readServerRoutes())).toHaveLength(17)
  })

  for (const [file, { Route }] of Object.entries(modules)) {
    it(`${Route.options.id} map matches the registered handler keys (${file.split('/').pop()})`, () => {
      const id = Route.options.id as string
      const handlers = Object.keys(Route.options.server?.handlers ?? {}).sort()
      expect([...(readServerRoutes()[id] ?? [])].sort()).toEqual(handlers)
    })
  }
})

describe('parseHandlerMethods', () => {
  const route = (handlers: string) =>
    `export const Route = createFileRoute('/x')({ server: { handlers: { ${handlers} } } })`

  it('reads method keys, including nested braces and comments', () => {
    const source = route(`
      // GET: not this one
      GET: privateMethod(async ({ request }) => { return { a: 1 } }),
      /* DELETE: nor this */
      POST: privateMethod(create, { note: 'PUT: no' }),
    `)
    expect(parseHandlerMethods(source, 'x.ts')).toEqual(['GET', 'POST'])
  })

  it('picks up HEAD, OPTIONS and ANY', () => {
    expect(parseHandlerMethods(route('GET: a, HEAD: b, OPTIONS: c, ANY: d'), 'x.ts')).toEqual([
      'GET',
      'HEAD',
      'OPTIONS',
      'ANY',
    ])
  })

  it('reads shorthand keys', () => {
    expect(parseHandlerMethods(route('GET, POST'), 'x.ts')).toEqual(['GET', 'POST'])
  })

  it.each([
    ['no handlers object', "export const Route = createFileRoute('/x')({})"],
    ['a handlers reference', "createFileRoute('/x')({ server: { handlers: sharedHandlers } })"],
    ['an empty handlers object', route('')],
    ['a spread', route('...shared')],
    ['an unknown key', route('GET: a, FETCH: b')],
    ['unbalanced braces', "createFileRoute('/x')({ server: { handlers: { GET: a, "],
  ])('throws on %s', (_name, source) => {
    expect(() => parseHandlerMethods(source, 'x.ts')).toThrow(/x\.ts/)
  })
})

// Runs the generated runtime plugin against a recording stand-in for the
// Nitro app and returns what the app received.
function loadPlugin(serverRoutes: Record<string, string[]>) {
  const code = nitroCompatPlugin(serverRoutes).replace('export default', 'return')
  return new Function(code)() as (nitroApp: {
    fetch: (req: Request) => Promise<Response>
  }) => void
}

function arrange(serverRoutes: Record<string, string[]>, respond?: (req: Request) => Response) {
  const received: Request[] = []
  const nitroApp = {
    fetch: vi.fn(async (req: Request) => {
      received.push(req)
      return respond ? respond(req) : new Response('ok')
    }),
  }
  loadPlugin(serverRoutes)(nitroApp)
  return { nitroApp, received }
}

const routes = { '/api/items': ['GET', 'POST'], '/auth/callback': ['GET'], '/api/any': ['ANY'] }

describe('nitro compat plugin: request routing', () => {
  const send = async (
    method: string,
    path: string,
    serverRoutes: Record<string, string[]> = routes,
  ) => {
    const { nitroApp, received } = arrange(serverRoutes)
    await nitroApp.fetch(new Request(`http://localhost${path}`, { method }))
    const seen = received.at(-1) as Request
    return { method: seen.method, path: new URL(seen.url).pathname + new URL(seen.url).search }
  }

  it('passes registered methods through untouched', async () => {
    expect(await send('GET', '/api/items?q=1')).toEqual({ method: 'GET', path: '/api/items?q=1' })
    expect(await send('POST', '/api/items')).toEqual({ method: 'POST', path: '/api/items' })
  })

  it.each(['HEAD', 'OPTIONS', 'PUT', 'DELETE', 'PURGE'])(
    'sends unregistered %s to the router 404',
    async (method) => {
      expect(await send(method, '/api/items')).toEqual({ method: 'PURGE', path: '/api/items' })
    },
  )

  it('honours ANY', async () => {
    expect((await send('DELETE', '/api/any')).method).toBe('DELETE')
    expect((await send('HEAD', '/api/any')).method).toBe('HEAD')
  })

  it('honours a registered HEAD or OPTIONS handler', async () => {
    const map = { '/api/items': ['GET', 'HEAD', 'OPTIONS'] }
    expect((await send('HEAD', '/api/items', map)).method).toBe('HEAD')
    expect((await send('OPTIONS', '/api/items', map)).method).toBe('OPTIONS')
    expect((await send('POST', '/api/items', map)).method).toBe('PURGE')
  })

  it('404s a wrong-case path, whatever the method', async () => {
    expect(await send('GET', '/API/items')).toEqual({ method: 'PURGE', path: '/API/items' })
    expect((await send('POST', '/Api/Items')).method).toBe('PURGE')
  })

  it('matches percent-encoded and dot-segment spellings after normalising', async () => {
    expect((await send('GET', '/%61pi/items')).method).toBe('GET')
    expect((await send('POST', '/%61pi/items')).method).toBe('POST')
    expect((await send('PUT', '/%61pi/items')).method).toBe('PURGE')
    expect((await send('PUT', '/api/./items')).method).toBe('PURGE')
  })

  it('collapses a leading double slash on a registered request', async () => {
    expect(await send('GET', '//api/items')).toEqual({ method: 'GET', path: '/api/items' })
    expect(await send('PUT', '//api/items')).toEqual({ method: 'PURGE', path: '/api/items' })
  })

  it('keeps the body of a rewritten request that is still served', async () => {
    const { nitroApp, received } = arrange(routes)
    await nitroApp.fetch(
      new Request('http://localhost//api/items', { method: 'POST', body: '{"a":1}' }),
    )
    const seen = received[0]
    expect(seen.method).toBe('POST')
    expect(await seen.text()).toBe('{"a":1}')
  })

  it('404s trailing-slash misses on the canonical path, not a redirect', async () => {
    expect(await send('PUT', '/api/items/')).toEqual({ method: 'PURGE', path: '/api/items' })
    expect(await send('PUT', '/api/items//?x=1')).toEqual({
      method: 'PURGE',
      path: '/api/items?x=1',
    })
  })

  it('404s a trailing slash on /assets like the old server, not a redirect', async () => {
    expect(await send('GET', '/assets/')).toEqual({ method: 'PURGE', path: '/assets' })
    expect(await send('GET', '/assets/x.js')).toEqual({ method: 'GET', path: '/assets/x.js' })
  })

  it('leaves pages and unknown paths alone', async () => {
    expect(await send('GET', '/exercises')).toEqual({ method: 'GET', path: '/exercises' })
    expect(await send('POST', '/api/unknown')).toEqual({ method: 'POST', path: '/api/unknown' })
  })
})

describe('nitro compat plugin: responses and relative fetch', () => {
  it('restores charset=UTF-8 on HTML and keeps every Set-Cookie', async () => {
    const { nitroApp } = arrange(routes, () => {
      const headers = new Headers({ 'content-type': 'text/html; charset=utf-8' })
      headers.append('set-cookie', 'a=1; Path=/')
      headers.append('set-cookie', 'b=2; Path=/')
      return new Response('<p>hi</p>', { status: 404, headers })
    })
    const res = await nitroApp.fetch(new Request('http://localhost/nope'))
    expect(res.status).toBe(404)
    expect(res.headers.get('content-type')).toBe('text/html; charset=UTF-8')
    expect(res.headers.getSetCookie()).toEqual(['a=1; Path=/', 'b=2; Path=/'])
    expect(await res.text()).toBe('<p>hi</p>')
  })

  it('leaves other content types alone', async () => {
    const { nitroApp } = arrange(routes, () => Response.json({ ok: true }))
    const res = await nitroApp.fetch(new Request('http://localhost/api/items'))
    expect(res.headers.get('content-type')).toBe('application/json')
  })

  it('serves relative fetch() in-process and leaves absolute URLs to the real fetch', async () => {
    const realFetch = globalThis.fetch
    const absolute = vi.fn(async () => new Response('remote'))
    globalThis.fetch = absolute as unknown as typeof fetch
    try {
      const { received } = arrange(routes)
      expect(await (await fetch('/api/items?x=1')).text()).toBe('ok')
      expect(new URL(received[0].url).pathname).toBe('/api/items')
      expect(received).toHaveLength(1)
      expect(await (await fetch('https://example.com/x')).text()).toBe('remote')
      expect(absolute).toHaveBeenCalledTimes(1)
    } finally {
      globalThis.fetch = realFetch
    }
  })
})
