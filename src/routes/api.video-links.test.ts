// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { getAuthenticatedUser } = vi.hoisted(() => ({ getAuthenticatedUser: vi.fn() }))
vi.mock('../lib/supabase/server', () => ({ getAuthenticatedUser }))

import { stubSupabase } from '../../tests/contract/stub-supabase'
import { Route } from './api.video-links'

const handlers = (
  Route.options as unknown as {
    server: { handlers: { GET: (ctx: { request: Request }) => Promise<Response> } }
  }
).server.handlers

describe('GET /api/video-links route wiring', () => {
  beforeEach(() => getAuthenticatedUser.mockReset())

  it('marks the response private, no-store', async () => {
    getAuthenticatedUser.mockResolvedValue({
      user: { id: 'u1' },
      supabase: stubSupabase({ workout_sessions: [] }),
      responseHeaders: new Headers(),
    })
    const res = await handlers.GET({ request: new Request('http://test/api/video-links') })
    expect(res.status).toBe(200)
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  })

  it('answers 401 without a session', async () => {
    getAuthenticatedUser.mockResolvedValue({
      user: null,
      supabase: stubSupabase({ workout_sessions: [] }),
      responseHeaders: new Headers(),
    })
    const res = await handlers.GET({ request: new Request('http://test/api/video-links') })
    expect(res.status).toBe(401)
  })
})
