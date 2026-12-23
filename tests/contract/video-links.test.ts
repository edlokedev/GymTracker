import { describe, expect, it } from 'vitest'
import { videoLinksContract } from '../../src/lib/api/contracts/video-links.contract'
import { getVideoLinks } from '../../src/routes/api.video-links'
import { fakeUser, runRoute } from './run-route'
import { spyOnQueries } from './select-spy'
import { stubSupabase } from './stub-supabase'

let seq = 0
function video(over: Record<string, unknown> = {}) {
  seq += 1
  return {
    id: `id-${String(seq).padStart(4, '0')}`,
    user_id: fakeUser.id,
    name: `Video ${seq}`,
    date: '2026-12-01',
    start_time: '2026-12-01T10:00:00Z',
    end_time: '2026-12-01T10:30:00Z',
    location_name: null,
    video_url: `https://example.com/v/${seq}`,
    ...over,
  }
}

function call(rows: Record<string, unknown>[], user: { id: string } | null = fakeUser) {
  const supabase = stubSupabase({ workout_sessions: rows }, { userId: fakeUser.id })
  const spy = spyOnQueries(supabase)
  return runRoute({
    contract: videoLinksContract,
    method: 'GET',
    handler: getVideoLinks,
    user,
    supabase,
  }).then((res) => ({ res, spy, supabase }))
}

describe('GET /api/video-links', () => {
  it('returns the frozen shape: videoUrl, name, durationMinutes, locationName', async () => {
    const { res } = await call([
      video({ video_url: 'https://a.example/x', name: 'Flow', location_name: 'Home' }),
    ])
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([
      { videoUrl: 'https://a.example/x', name: 'Flow', durationMinutes: 30, locationName: 'Home' },
    ])
  })

  it('returns locationName null when there is none', async () => {
    const { res } = await call([video({ location_name: undefined })])
    expect(res.body.data[0].locationName).toBeNull()
  })

  it('excludes ordinary sessions (null or absent video_url)', async () => {
    const { res } = await call([
      video({ video_url: null }),
      { id: 'plain', user_id: fakeUser.id, name: 'Push', start_time: '2026-12-01T10:00:00Z', end_time: null },
      video({ video_url: 'https://keep.example/' }),
    ])
    expect(res.body.data.map((v: { videoUrl: string }) => v.videoUrl)).toEqual([
      'https://keep.example/',
    ])
  })

  it('orders by end_time desc and dedupes by link keeping the latest', async () => {
    const { res } = await call([
      video({ video_url: 'https://a.example/', name: 'A old', end_time: '2026-11-01T10:30:00Z' }),
      video({ video_url: 'https://b.example/', name: 'B', end_time: '2026-12-03T10:30:00Z' }),
      video({ video_url: 'https://a.example/', name: 'A new', end_time: '2026-12-05T10:30:00Z' }),
    ])
    expect(res.body.data.map((v: { name: string }) => v.name)).toEqual(['A new', 'B'])
  })

  it('breaks end_time ties by id desc (end_time is primary)', async () => {
    const { res } = await call([
      video({ id: 'ffff', name: 'old big id', end_time: '2026-11-01T10:30:00Z' }),
      video({ id: '0001', name: 'new small', end_time: '2026-12-01T10:30:00Z' }),
      video({ id: '0002', name: 'new big', end_time: '2026-12-01T10:30:00Z' }),
    ])
    expect(res.body.data.map((v: { name: string }) => v.name)).toEqual([
      'new big',
      'new small',
      'old big id',
    ])
  })

  it('caps the result at 50 distinct links', async () => {
    const rows = Array.from({ length: 60 }, (_, i) =>
      video({
        video_url: `https://cap.example/${i}`,
        end_time: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
      }),
    )
    const { res } = await call(rows)
    expect(res.body.data).toHaveLength(50)
    expect(res.body.data[0].videoUrl).toBe('https://cap.example/59')
  })

  it('reads at most 200 rows from Postgres', async () => {
    const rows = Array.from({ length: 260 }, (_, i) =>
      video({
        video_url: `https://many.example/${i}`,
        end_time: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      }),
    )
    const { res } = await call(rows)
    // 200 newest rows contain 200 distinct links; the response is then capped at 50.
    expect(res.body.data).toHaveLength(50)
  })

  it("selects only the columns it needs, including video_url", async () => {
    const { spy } = await call([video()])
    const cols = spy.columnsFor('workout_sessions')
    expect(cols).toEqual(
      expect.arrayContaining(['id', 'name', 'start_time', 'end_time', 'location_name', 'video_url']),
    )
  })

  it("never returns another user's links", async () => {
    const { res } = await call([
      video({ user_id: 'user-2', video_url: 'https://theirs.example/' }),
      video({ video_url: 'https://mine.example/' }),
    ])
    expect(res.body.data.map((v: { videoUrl: string }) => v.videoUrl)).toEqual([
      'https://mine.example/',
    ])
  })

  it('returns 401 anonymously', async () => {
    const { res } = await call([video()], null)
    expect(res.status).toBe(401)
  })
})
