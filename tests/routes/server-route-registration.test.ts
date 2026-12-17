// @vitest-environment node
import { describe, expect, it } from 'vitest'
// Importing the generated tree is what assigns each route its id and path.
import '../../src/routeTree.gen'

// Guards the server-route migration: every API module registers its path and
// the exact method map the pre-migration `createServerFileRoute().methods()`
// carried. A typo'd method key would otherwise ship as a silent 404.
const expected: Record<string, { load: () => Promise<unknown>; path: string; methods: string[] }> =
  {
    calendarData: {
      load: () => import('../../src/routes/api.calendar-data'),
      path: '/api/calendar-data',
      methods: ['GET'],
    },
    equipmentTypes: {
      load: () => import('../../src/routes/api.equipment-types'),
      path: '/api/equipment-types',
      methods: ['GET'],
    },
    exerciseCategories: {
      load: () => import('../../src/routes/api.exercise-categories'),
      path: '/api/exercise-categories',
      methods: ['GET'],
    },
    exerciseFavorites: {
      load: () => import('../../src/routes/api.exercise-favorites'),
      path: '/api/exercise-favorites',
      methods: ['GET', 'POST', 'DELETE'],
    },
    exercisesCustom: {
      load: () => import('../../src/routes/api.exercises.custom'),
      path: '/api/exercises/custom',
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    },
    exercisesRecent: {
      load: () => import('../../src/routes/api.exercises.recent'),
      path: '/api/exercises/recent',
      methods: ['GET'],
    },
    exercisesSearch: {
      load: () => import('../../src/routes/api.exercises.search'),
      path: '/api/exercises/search',
      methods: ['GET'],
    },
    exercisesSuggested: {
      load: () => import('../../src/routes/api.exercises.suggested'),
      path: '/api/exercises/suggested',
      methods: ['GET'],
    },
    muscleGroups: {
      load: () => import('../../src/routes/api.muscle-groups'),
      path: '/api/muscle-groups',
      methods: ['GET'],
    },
    nextWorkout: {
      load: () => import('../../src/routes/api.next-workout'),
      path: '/api/next-workout',
      methods: ['GET'],
    },
    progress: {
      load: () => import('../../src/routes/api.progress'),
      path: '/api/progress',
      methods: ['GET'],
    },
    workoutDetails: {
      load: () => import('../../src/routes/api.workout-details'),
      path: '/api/workout-details',
      methods: ['GET'],
    },
    videoLinks: {
      load: () => import('../../src/routes/api.video-links'),
      path: '/api/video-links',
      methods: ['GET'],
    },
    workoutLocations: {
      load: () => import('../../src/routes/api.workout-locations'),
      path: '/api/workout-locations',
      methods: ['GET'],
    },
    workoutSessions: {
      load: () => import('../../src/routes/api.workout-sessions'),
      path: '/api/workout-sessions',
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    },
    workoutSets: {
      load: () => import('../../src/routes/api.workout-sets'),
      path: '/api/workout-sets',
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    },
    workoutTemplates: {
      load: () => import('../../src/routes/api.workout-templates'),
      path: '/api/workout-templates',
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
    },
    authCallback: {
      load: () => import('../../src/routes/auth.callback'),
      path: '/auth/callback',
      methods: ['GET'],
    },
  }

type RouteModule = {
  Route: { options: { id?: string; server?: { handlers?: Record<string, unknown> } } }
}

describe('server route registration', () => {
  it('covers all 18 server route modules', () => {
    expect(Object.keys(expected)).toHaveLength(18)
  })

  for (const [name, { load, path, methods }] of Object.entries(expected)) {
    it(`${name} registers ${methods.join('/')} on ${path}`, async () => {
      const { Route } = (await load()) as RouteModule
      const handlers = Route.options.server?.handlers ?? {}
      expect(Object.keys(handlers).sort()).toEqual([...methods].sort())
      for (const handler of Object.values(handlers)) expect(handler).toBeTypeOf('function')
      expect((Route.options as { id?: string }).id).toBe(path)
    })
  }
})
