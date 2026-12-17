// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { asUser, createMigratedDb, createUser, sqlState } from './pglite-harness'

const ALICE = '00000000-0000-4000-8000-000000000001'
const BOB = '00000000-0000-4000-8000-000000000002'
const LINK = 'https://www.youtube.com/watch?v=abc123'

let db: PGlite

beforeAll(async () => {
  db = await createMigratedDb()
  await createUser(db, ALICE)
  await createUser(db, BOB)
  await db.exec(`insert into public.exercise_categories (id, name) values ('cat-1','Legs');
    insert into public.exercises (id, name, category_id) values ('ex-1','Squat','cat-1');`)
}, 60_000)

afterAll(async () => {
  await db.close()
})


type Fields = {
  name?: string | null
  video_url?: string | null
  start?: string
  end?: string | null
  date?: string
}

// Insert a session as `userId` through RLS; returns the new id.
async function insertSession(userId: string, f: Fields = {}): Promise<string> {
  return asUser(db, userId, async () => {
    const r = await db.query<{ id: string }>(
      `insert into public.workout_sessions (user_id, name, date, start_time, end_time, video_url)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [
        userId,
        f.name === undefined ? 'Morning flow' : f.name,
        f.date ?? '2026-12-17',
        f.start ?? '2026-12-17T10:00:00Z',
        f.end === undefined ? '2026-12-17T10:30:00Z' : f.end,
        f.video_url === undefined ? null : f.video_url,
      ],
    )
    return r.rows[0].id
  })
}

const insertVideo = (userId: string, f: Fields = {}) =>
  insertSession(userId, { video_url: LINK, ...f })

const insertSet = (userId: string, workoutId: string, setNumber = 1) =>
  asUser(db, userId, () =>
    db.query(
      `insert into public.workout_sets (workout_id, exercise_id, set_number) values ($1, 'ex-1', $2)`,
      [workoutId, setNumber],
    ),
  )

const updateSession = (userId: string, id: string, setClause: string, params: unknown[] = []) =>
  asUser(db, userId, () =>
    db.query(`update public.workout_sessions set ${setClause} where id = $1 returning id`, [id, ...params]),
  )

describe('video_url column', () => {
  it('exists, nullable, on workout_sessions', async () => {
    const r = await db.query<{ is_nullable: string }>(
      `select is_nullable from information_schema.columns
       where table_schema='public' and table_name='workout_sessions' and column_name='video_url'`,
    )
    expect(r.rows[0]?.is_nullable).toBe('YES')
  })

  it('leaves ordinary sessions (null link, no end, no name) untouched', async () => {
    await expect(insertSession(ALICE, { name: null, end: null })).resolves.toBeTruthy()
  })
})

describe('workout_sessions_video_workout_check', () => {
  it('accepts a valid Video Workout', async () => {
    await expect(insertVideo(ALICE)).resolves.toBeTruthy()
  })

  it.each([
    ['javascript: protocol', { video_url: 'javascript:alert(1)' }],
    ['internal whitespace', { video_url: 'https://example.com/a b' }],
    ['no authority (https://)', { video_url: 'https://' }],
    ['no authority (https://?)', { video_url: 'https://?x=1' }],
    ['link over 2048 chars', { video_url: `https://example.com/${'a'.repeat(2048)}` }],
    ['end equal to start', { end: '2026-12-17T10:00:00Z' }],
    ['end before start', { end: '2026-12-17T09:00:00Z' }],
    ['under one minute', { end: '2026-12-17T10:00:59Z' }],
    ['no end_time', { end: null }],
    ['over 10 hours', { end: '2026-12-17T20:00:01Z' }],
    ['blank name', { name: '   ' }],
    ['null name', { name: null }],
    ['name over 100 chars', { name: 'x'.repeat(101) }],
  ] as [string, Fields][])('rejects %s with 23514', async (_label, f) => {
    expect(await sqlState(() => insertVideo(ALICE, f))).toBe('23514')
  })

  it('accepts exactly 1 minute and exactly 10 hours', async () => {
    await expect(insertVideo(ALICE, { end: '2026-12-17T10:01:00Z' })).resolves.toBeTruthy()
    await expect(insertVideo(ALICE, { end: '2026-12-17T20:00:00Z' })).resolves.toBeTruthy()
  })
})

describe('no sets on a Video Workout (GYM05)', () => {
  it('rejects a set inserted into a Video Workout', async () => {
    const id = await insertVideo(ALICE)
    expect(await sqlState(() => insertSet(ALICE, id))).toBe('GYM05')
  })

  it('rejects reassigning an existing set into a Video Workout', async () => {
    const video = await insertVideo(ALICE)
    const ordinary = await insertSession(ALICE)
    await insertSet(ALICE, ordinary)
    const state = await sqlState(() =>
      asUser(db, ALICE, () =>
        db.query('update public.workout_sets set workout_id = $1 where workout_id = $2', [
          video,
          ordinary,
        ]),
      ),
    )
    expect(state).toBe('GYM05')
  })

  it('still allows sets on an ordinary session', async () => {
    const ordinary = await insertSession(ALICE)
    await expect(insertSet(ALICE, ordinary)).resolves.toBeTruthy()
  })

  it('maps another user’s Video Workout to not-found (RLS 42501), never GYM05', async () => {
    const aliceVideo = await insertVideo(ALICE)
    expect(await sqlState(() => insertSet(BOB, aliceVideo))).toBe('42501')
  })
})

describe('session kind is immutable (GYM06)', () => {
  it('rejects attaching a link to an empty ordinary session', async () => {
    const id = await insertSession(ALICE)
    expect(await sqlState(() => updateSession(ALICE, id, 'video_url = $2', [LINK]))).toBe('GYM06')
  })

  it('rejects clearing a link', async () => {
    const id = await insertVideo(ALICE)
    expect(await sqlState(() => updateSession(ALICE, id, 'video_url = null'))).toBe('GYM06')
  })

  it('allows changing a link to another valid link', async () => {
    const id = await insertVideo(ALICE)
    const next = 'https://vimeo.com/123'
    const r = await updateSession(ALICE, id, 'video_url = $2', [next])
    expect(r.rows).toHaveLength(1)
  })

  it('allows metadata-only updates on both kinds', async () => {
    const video = await insertVideo(ALICE)
    const ordinary = await insertSession(ALICE)
    expect((await updateSession(ALICE, video, "notes = 'ok'")).rows).toHaveLength(1)
    expect((await updateSession(ALICE, ordinary, "notes = 'ok'")).rows).toHaveLength(1)
  })
})

describe('RLS and the triggers together', () => {
  it('hides another user’s Video Workout and ignores their writes', async () => {
    const id = await insertVideo(ALICE)
    const seen = await asUser(db, BOB, () =>
      db.query('select id from public.workout_sessions where id = $1', [id]),
    )
    expect(seen.rows).toHaveLength(0)
    const upd = await updateSession(BOB, id, "notes = 'hijack'")
    expect(upd.rows).toHaveLength(0)
  })

  it('runs triggers as invoker with an empty search_path', async () => {
    const r = await db.query<{ prosecdef: boolean; proconfig: string[] }>(
      `select prosecdef, proconfig from pg_proc
       where proname in ('enforce_workout_session_kind','enforce_video_workout_has_no_sets')`,
    )
    expect(r.rows).toHaveLength(2)
    for (const row of r.rows) {
      expect(row.prosecdef).toBe(false)
      expect(row.proconfig).toContain('search_path=""')
    }
  })
})

describe('stored timestamps are UTC-normalized; metadata-only update keeps the date', () => {
  it('keeps date 2026-12-17 after a notes-only update on a +08:00 start', async () => {
    const id = await insertVideo(ALICE, {
      date: '2026-12-17',
      start: '2026-12-17T00:10:00+08:00',
      end: '2026-12-17T00:40:00+08:00',
    })
    await updateSession(ALICE, id, "notes = 'felt good'")
    const r = await db.query<{ date: string; start_time: string }>(
      `select to_char(date, 'YYYY-MM-DD') as date,
              to_char(start_time at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as start_time
       from public.workout_sessions where id = $1`,
      [id],
    )
    expect(r.rows[0]).toEqual({ date: '2026-12-17', start_time: '2026-12-16T16:10:00Z' })
  })
})

describe('suggestion ordering (end_time desc, id desc) on real Postgres', () => {
  it('orders by end_time first, then id, even when they conflict', async () => {
    const carol = '00000000-0000-4000-8000-000000000003'
    await createUser(db, carol)
    const ins = (id: string, end: string) =>
      asUser(db, carol, () =>
        db.query(
          `insert into public.workout_sessions (id, user_id, name, date, start_time, end_time, video_url)
           values ($1, $2, 'v', '2026-12-17', $3::timestamptz - interval '10 minutes', $3::timestamptz, $4)`,
          [id, carol, end, LINK],
        ),
      )
    const OLD_BIG_ID = 'ffffffff-0000-4000-8000-000000000001'
    const NEW_SMALL_ID = '00000000-0000-4000-8000-0000000000a1'
    const NEW_BIG_ID = '00000000-0000-4000-8000-0000000000b1'
    await ins(OLD_BIG_ID, '2026-12-10T10:00:00Z')
    await ins(NEW_SMALL_ID, '2026-12-16T10:00:00Z')
    await ins(NEW_BIG_ID, '2026-12-16T10:00:00Z')
    const r = await asUser(db, carol, () =>
      db.query<{ id: string }>(
        'select id from public.workout_sessions where video_url is not null order by end_time desc, id desc limit 200',
      ),
    )
    expect(r.rows.map((x) => x.id)).toEqual([NEW_BIG_ID, NEW_SMALL_ID, OLD_BIG_ID])
  })
})
