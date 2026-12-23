import { describe, expect, it } from 'vitest'
import { stubSupabase } from './stub-supabase'

describe('stubSupabase .order()', () => {
  it('applies chained orders lexicographically: the first call is primary', async () => {
    const sb = stubSupabase({
      t: [
        { id: 'a', end: 1 },
        { id: 'z', end: 1 },
        { id: 'm', end: 2 },
        { id: 'b', end: 2 },
      ],
    })
    const { data } = await sb
      .from('t')
      .select('*')
      .order('end', { ascending: false })
      .order('id', { ascending: false })
    expect(data.map((r: { id: string }) => r.id)).toEqual(['m', 'b', 'z', 'a'])
  })

  it('keeps the existing single-key behaviour with nulls first ascending', async () => {
    const sb = stubSupabase({ t: [{ id: 'a', k: 2 }, { id: 'b', k: null }, { id: 'c', k: 1 }] })
    const { data } = await sb.from('t').select('*').order('k', { ascending: true })
    expect(data.map((r: { id: string }) => r.id)).toEqual(['b', 'c', 'a'])
  })
})

describe('stubSupabase .not(col, "is", null)', () => {
  it('treats an absent column (undefined) as NULL, mirroring .is()', async () => {
    const sb = stubSupabase({
      t: [{ id: 'has', video_url: 'https://x.example' }, { id: 'absent' }, { id: 'nul', video_url: null }],
    })
    const { data } = await sb.from('t').select('*').not('video_url', 'is', null)
    expect(data.map((r: { id: string }) => r.id)).toEqual(['has'])
  })

  it('still compares by inequality for other values', async () => {
    const sb = stubSupabase({ t: [{ id: 'a', k: 1 }, { id: 'b', k: 2 }] })
    const { data } = await sb.from('t').select('*').not('k', 'eq', 1)
    expect(data.map((r: { id: string }) => r.id)).toEqual(['b'])
  })
})
