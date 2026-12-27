import { describe, expect, it, vi } from 'vitest'
import { BadRequestError, NotFoundError } from '../../api/errors'
import type { AppSupabaseClient } from '../query-client'
import { workoutTemplateQueries } from './workout-templates'

type QueryOp = { name: string; args: unknown[] }

type TableState = {
  data?: unknown[]
  singleData?: unknown
  error?: { code?: string; message?: string } | null
  // When set, a builder whose last op is `delete` resolves with this error.
  deleteError?: { code?: string; message?: string } | null
  ops: QueryOp[]
}

class FakeBuilder {
  private state: TableState

  constructor(state: TableState) {
    this.state = state
  }

  select(...args: unknown[]) {
    this.state.ops.push({ name: 'select', args })
    return this
  }

  eq(...args: unknown[]) {
    this.state.ops.push({ name: 'eq', args })
    return this
  }

  in(...args: unknown[]) {
    this.state.ops.push({ name: 'in', args })
    return this
  }

  order(...args: unknown[]) {
    this.state.ops.push({ name: 'order', args })
    return this
  }

  insert(...args: unknown[]) {
    this.state.ops.push({ name: 'insert', args })
    return this
  }

  update(...args: unknown[]) {
    this.state.ops.push({ name: 'update', args })
    return this
  }

  delete(...args: unknown[]) {
    this.state.ops.push({ name: 'delete', args })
    return this
  }

  // biome-ignore lint/suspicious/noThenProperty: Supabase builders are awaited directly.
  then(resolve: (value: unknown) => void) {
    const isDelete =
      this.state.ops.at(-1)?.name === 'delete' || this.state.ops.some((o) => o.name === 'delete')
    if (isDelete && this.state.deleteError !== undefined) {
      resolve({ data: [], error: this.state.deleteError })
      return
    }
    resolve({ data: this.state.data ?? [], error: this.state.error ?? null })
  }

  single() {
    return Promise.resolve({
      data: this.state.singleData ?? this.state.data?.[0] ?? null,
      error: this.state.error ?? null,
    })
  }

  maybeSingle() {
    return Promise.resolve({
      data: this.state.singleData ?? this.state.data?.[0] ?? null,
      error: this.state.error ?? null,
    })
  }
}

function makeClient(states: Record<string, Omit<TableState, 'ops'> & { ops?: QueryOp[] }>) {
  const tableStates = Object.fromEntries(
    Object.entries(states).map(([table, state]) => [table, { ...state, ops: state.ops ?? [] }]),
  ) as Record<string, TableState>

  return {
    client: {
      from(table: string) {
        return new FakeBuilder(tableStates[table])
      },
    } as unknown as AppSupabaseClient,
    states: tableStates,
  }
}

const templateRow = {
  id: 'template-1',
  user_id: 'user-1',
  name: 'Push Day',
  notes: null,
  source_session_id: 'session-1',
  is_archived: false,
  last_used_at: null,
  created_at: '2026-06-01T10:00:00.000Z',
  updated_at: '2026-06-01T10:00:00.000Z',
}

describe('workoutTemplateQueries', () => {
  it('creates a template from a completed session with exercise order and target set counts', async () => {
    const { client, states } = makeClient({
      workout_sessions: {
        singleData: {
          id: 'session-1',
          user_id: 'user-1',
          name: 'Push Day',
          date: '2026-06-01',
          start_time: '2026-06-01T10:00:00.000Z',
          end_time: '2026-06-01T11:00:00.000Z',
          notes: null,
          created_at: '2026-06-01T10:00:00.000Z',
          updated_at: '2026-06-01T11:00:00.000Z',
        },
      },
      workout_sets: {
        data: [
          { exercise_id: 'bench', set_number: 1, created_at: '2026-06-01T10:01:00.000Z' },
          { exercise_id: 'bench', set_number: 2, created_at: '2026-06-01T10:05:00.000Z' },
          { exercise_id: 'row', set_number: 3, created_at: '2026-06-01T10:10:00.000Z' },
        ],
      },
      workout_templates: {
        singleData: templateRow,
        data: [templateRow],
      },
      workout_template_exercises: {
        data: [
          {
            id: 'template-exercise-1',
            template_id: 'template-1',
            exercise_id: 'bench',
            position: 1,
            target_sets: 2,
            notes: null,
            created_at: '2026-06-01T10:00:00.000Z',
          },
          {
            id: 'template-exercise-2',
            template_id: 'template-1',
            exercise_id: 'row',
            position: 2,
            target_sets: 1,
            notes: null,
            created_at: '2026-06-01T10:00:00.000Z',
          },
        ],
      },
      exercises: {
        data: [],
      },
    })

    await workoutTemplateQueries.create(client, 'user-1', { sourceSessionId: 'session-1' })

    expect(states.workout_templates.ops).toContainEqual({
      name: 'insert',
      args: [
        {
          user_id: 'user-1',
          name: 'Push Day',
          notes: null,
          source_session_id: 'session-1',
        },
      ],
    })
    expect(states.workout_template_exercises.ops).toContainEqual({
      name: 'insert',
      args: [
        [
          {
            template_id: 'template-1',
            exercise_id: 'bench',
            position: 1,
            target_sets: 2,
            notes: null,
          },
          {
            template_id: 'template-1',
            exercise_id: 'row',
            position: 2,
            target_sets: 1,
            notes: null,
          },
        ],
      ],
    })
  })

  describe('create() failure handling', () => {
    const exerciseInput = { exercises: [{ exerciseId: 'bench', targetSets: 3 }] }
    const insertFailure = { code: 'XX000', message: 'child insert exploded' }

    function arrange(overrides: { deleteError?: TableState['deleteError'] } = {}) {
      return makeClient({
        workout_templates: {
          singleData: templateRow,
          data: [templateRow],
          deleteError: overrides.deleteError,
        },
        workout_template_exercises: { error: insertFailure },
        exercises: { data: [] },
      })
    }

    it('deletes the just-created template and rethrows the original error when the child insert fails', async () => {
      const { client, states } = arrange()

      await expect(
        workoutTemplateQueries.create(client, 'user-1', exerciseInput),
      ).rejects.toMatchObject({ message: 'child insert exploded' })

      const ops = states.workout_templates.ops
      expect(ops).toContainEqual({ name: 'delete', args: [] })
      expect(ops).toContainEqual({ name: 'eq', args: ['id', 'template-1'] })
    })

    it('still throws the original error and logs when the compensating delete also fails', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const { client } = arrange({ deleteError: { code: 'XX001', message: 'delete exploded' } })

      await expect(
        workoutTemplateQueries.create(client, 'user-1', exerciseInput),
      ).rejects.toMatchObject({ message: 'child insert exploded' })

      expect(consoleError).toHaveBeenCalled()
      consoleError.mockRestore()
    })

    it('rejects a non-array exercises payload with BadRequestError before inserting anything', async () => {
      const { client, states } = arrange()

      await expect(
        workoutTemplateQueries.create(client, 'user-1', {
          exercises: 'bench' as unknown as [],
        }),
      ).rejects.toBeInstanceOf(BadRequestError)

      expect(states.workout_templates.ops.some((o) => o.name === 'insert')).toBe(false)
    })
  })

  describe('update()', () => {
    function arrange(error: { code?: string; message?: string } | null = null) {
      const { client, states } = makeClient({
        workout_templates: { singleData: templateRow },
        workout_template_exercises: { data: [] },
        exercises: { data: [] },
      })
      const rpc = vi.fn().mockResolvedValue({ data: null, error })
      return { client: Object.assign(client, { rpc }) as AppSupabaseClient, states, rpc }
    }

    it('saves the details and the exercises in one database call', async () => {
      const { client, states, rpc } = arrange()

      const saved = await workoutTemplateQueries.update(client, 'template-1', {
        name: 'Push Day',
        notes: 'Heavy',
        exercises: [{ exerciseId: 'bench', targetSets: 3, notes: 'pause' }, { exerciseId: 'row' }],
      })

      expect(saved?.id).toBe('template-1')
      expect(rpc.mock.calls).toEqual([
        [
          'update_workout_template',
          {
            p_template_id: 'template-1',
            p_patch: { name: 'Push Day', notes: 'Heavy' },
            p_exercises: [
              { exercise_id: 'bench', target_sets: 3, notes: 'pause' },
              { exercise_id: 'row', target_sets: null, notes: null },
            ],
          },
        ],
      ])
      const writes = Object.values(states)
        .flatMap((state) => state.ops)
        .filter((op) => ['insert', 'update', 'delete'].includes(op.name))
      expect(writes).toEqual([])
    })

    it('leaves the exercises alone when none are given', async () => {
      const { client, rpc } = arrange()
      await workoutTemplateQueries.update(client, 'template-1', { is_archived: true })
      expect(rpc.mock.calls[0][1]).toEqual({
        p_template_id: 'template-1',
        p_patch: { is_archived: true },
        p_exercises: null,
      })
    })

    it('reports a template that is missing or not yours as not found', async () => {
      const { client } = arrange({ code: 'GYM04', message: 'workout template not found' })
      await expect(
        workoutTemplateQueries.update(client, 'template-1', { name: 'x' }),
      ).rejects.toBeInstanceOf(NotFoundError)
    })

    it('rejects exercises that are not a list before saving anything', async () => {
      const { client, rpc } = arrange()
      await expect(
        workoutTemplateQueries.update(client, 'template-1', {
          exercises: 'bench' as unknown as [],
        }),
      ).rejects.toBeInstanceOf(BadRequestError)
      expect(rpc).not.toHaveBeenCalled()
    })
  })
})
