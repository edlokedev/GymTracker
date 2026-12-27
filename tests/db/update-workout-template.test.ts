// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { asUser, createMigratedDb, createUser, sqlState } from './pglite-harness'

const ALICE = '00000000-0000-4000-8000-000000000001'
const BOB = '00000000-0000-4000-8000-000000000002'

let db: PGlite
let templateId: string

beforeAll(async () => {
  db = await createMigratedDb()
  await createUser(db, ALICE)
  await createUser(db, BOB)
  await db.exec(`insert into public.exercise_categories (id, name) values ('cat-1','Legs');
    insert into public.exercises (id, name, category_id)
    values ('squat','Squat','cat-1'), ('lunge','Lunge','cat-1'), ('plank','Plank','cat-1');`)
}, 60_000)

afterAll(async () => {
  await db.close()
})

// Alice's template: "Leg Day" with squat (3 sets) then lunge (2 sets).
beforeEach(async () => {
  templateId = await asUser(db, ALICE, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.workout_templates (user_id, name, notes)
       values ($1, 'Leg Day', 'Go slow') returning id`,
      [ALICE],
    )
    await db.query(
      `insert into public.workout_template_exercises
         (template_id, exercise_id, position, target_sets, notes)
       values ($1, 'squat', 1, 3, 'deep'), ($1, 'lunge', 2, 2, null)`,
      [rows[0].id],
    )
    return rows[0].id
  })
})

const save = (userId: string, patch: object, exercises: unknown = null) =>
  asUser(db, userId, () =>
    db.query('select public.update_workout_template($1, $2, $3)', [
      templateId,
      JSON.stringify(patch),
      exercises === null ? null : JSON.stringify(exercises),
    ]),
  )

async function stored() {
  const template = await db.query<{ name: string; notes: string | null; is_archived: boolean }>(
    'select name, notes, is_archived from public.workout_templates where id = $1',
    [templateId],
  )
  const exercises = await db.query(
    `select exercise_id, position, target_sets, notes from public.workout_template_exercises
     where template_id = $1 order by position`,
    [templateId],
  )
  return { ...template.rows[0], exercises: exercises.rows }
}

const ORIGINAL = {
  name: 'Leg Day',
  notes: 'Go slow',
  is_archived: false,
  exercises: [
    { exercise_id: 'squat', position: 1, target_sets: 3, notes: 'deep' },
    { exercise_id: 'lunge', position: 2, target_sets: 2, notes: null },
  ],
}

describe('update_workout_template', () => {
  it('replaces the details and the exercises, in the order given', async () => {
    await save(ALICE, { name: 'Legs', notes: null }, [
      { exercise_id: 'plank', target_sets: null, notes: 'hold' },
      { exercise_id: 'squat', target_sets: 5, notes: null },
    ])

    expect(await stored()).toEqual({
      name: 'Legs',
      notes: null,
      is_archived: false,
      exercises: [
        { exercise_id: 'plank', position: 1, target_sets: null, notes: 'hold' },
        { exercise_id: 'squat', position: 2, target_sets: 5, notes: null },
      ],
    })
  })

  it('leaves out what the caller leaves out', async () => {
    await save(ALICE, { is_archived: true })
    expect(await stored()).toEqual({ ...ORIGINAL, is_archived: true })
  })

  it('empties the exercises only when given an empty list', async () => {
    await save(ALICE, {}, [])
    expect(await stored()).toEqual({ ...ORIGINAL, exercises: [] })
  })

  it.each([
    ['an unknown exercise', '23503', [{ exercise_id: 'squat' }, { exercise_id: 'gone' }]],
    ['the same exercise twice', '23505', [{ exercise_id: 'plank' }, { exercise_id: 'plank' }]],
    ['a set count that is no number', '22P02', [{ exercise_id: 'plank', target_sets: 'many' }]],
    ['a missing exercise id', '23502', [{ target_sets: 3 }]],
  ])('changes nothing when the save fails on %s', async (_label, code, exercises) => {
    expect(await sqlState(() => save(ALICE, { name: 'Legs', notes: 'x' }, exercises))).toBe(code)
    expect(await stored()).toEqual(ORIGINAL)
  })

  it("reports another user's template as not found and leaves it alone", async () => {
    expect(await sqlState(() => save(BOB, { name: 'Mine' }, []))).toBe('GYM04')
    expect(await stored()).toEqual(ORIGINAL)
  })

  it('cannot be called without signing in', async () => {
    await db.exec('set role anon')
    try {
      expect(
        await sqlState(() =>
          db.query(`select public.update_workout_template($1, '{}', '[]')`, [templateId]),
        ),
      ).toBe('42501')
    } finally {
      await db.exec('reset role')
    }
    expect(await stored()).toEqual(ORIGINAL)
  })
})
