import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import {
  categories,
  categoryCounts,
  equipmentRows,
  exerciseRows,
  muscleRows,
  stubError,
} from './fixtures'

// Local PostgREST stand-in for the parity run. Two modes, both deterministic
// and secret-free:
//   success: fixed fixtures for every table the public routes read
//   error:   one fixed PostgREST error for every request
// A request the success mode has no fixture for is recorded in `unmatched`
// and answered 404, so a new query shape fails the run instead of passing
// silently.

export type StubMode = 'success' | 'error'

export interface Stub {
  url: string
  setMode(mode: StubMode): void
  unmatched: string[]
  close(): Promise<void>
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }

function respond(
  method: string,
  res: import('node:http').ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
) {
  res.writeHead(status, { ...JSON_HEADERS, ...extra })
  res.end(method === 'HEAD' ? undefined : JSON.stringify(body))
}

function successFor(method: string, url: URL) {
  const table = url.pathname.replace('/rest/v1/', '')
  const select = url.searchParams.get('select') ?? ''
  if (table === 'exercise_categories') return { body: categories }
  if (table !== 'exercises') return null
  if (method === 'HEAD') {
    const categoryId = (url.searchParams.get('category_id') ?? '').replace('eq.', '')
    const count = categoryCounts[categoryId] ?? 0
    return { body: [], headers: { 'content-range': `*/${count}` } }
  }
  if (select === 'equipment') return { body: equipmentRows }
  if (select === 'primary_muscles,secondary_muscles') return { body: muscleRows }
  if (select.includes('exercise_categories!inner')) {
    return {
      body: exerciseRows,
      headers: { 'content-range': `0-${exerciseRows.length - 1}/${exerciseRows.length}` },
    }
  }
  return null
}

export async function startStub(): Promise<Stub> {
  let mode: StubMode = 'success'
  const unmatched: string[] = []
  const server: Server = createServer((req, res) => {
    const method = req.method ?? 'GET'
    const url = new URL(req.url ?? '/', 'http://stub')
    if (mode === 'error') return respond(method, res, 500, stubError)
    const hit = url.pathname.startsWith('/rest/v1/') ? successFor(method, url) : null
    if (!hit) {
      unmatched.push(`${method} ${url.pathname}${url.search}`)
      return respond(method, res, 404, stubError)
    }
    respond(method, res, 200, hit.body, hit.headers)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    setMode: (next) => {
      mode = next
    },
    unmatched,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
