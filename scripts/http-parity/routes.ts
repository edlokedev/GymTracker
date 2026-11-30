// Every server route under test, with the methods it registers. Kept as a
// literal (not derived from the build under test) so a route that silently
// loses a method shows up as a parity diff, not as a shrunken matrix.
// `path` carries a query string where the route reads one.

export interface RouteSpec {
  path: string
  methods: string[]
}

export const routes: RouteSpec[] = [
  { path: '/api/calendar-data', methods: ['GET'] },
  { path: '/api/equipment-types', methods: ['GET'] },
  { path: '/api/exercise-categories', methods: ['GET'] },
  { path: '/api/exercise-favorites', methods: ['GET', 'POST', 'DELETE'] },
  { path: '/api/exercises/custom', methods: ['GET', 'POST', 'PATCH', 'DELETE'] },
  { path: '/api/exercises/recent', methods: ['GET'] },
  { path: '/api/exercises/search?query=row', methods: ['GET'] },
  { path: '/api/exercises/suggested', methods: ['GET'] },
  { path: '/api/muscle-groups', methods: ['GET'] },
  { path: '/api/next-workout', methods: ['GET'] },
  { path: '/api/progress', methods: ['GET'] },
  { path: '/api/workout-details', methods: ['GET'] },
  { path: '/api/workout-locations', methods: ['GET'] },
  { path: '/api/workout-sessions', methods: ['GET', 'POST', 'PATCH', 'DELETE'] },
  { path: '/api/workout-sets', methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
  { path: '/api/workout-templates', methods: ['GET', 'POST', 'PUT', 'DELETE'] },
  { path: '/auth/callback', methods: ['GET'] },
  // Callback branches: missing code (plain path above) and a failed exchange.
  { path: '/auth/callback?code=bad&next=/progress', methods: ['GET'] },
]

// Path spellings that must hit the same handler (or the same 404) as the plain
// path, plus trailing slashes. Registered methods are the plain route's.
const spellings = ['/API/equipment-types', '//api/equipment-types', '/%61pi/equipment-types', '/./api/equipment-types', '/api/../api/equipment-types', '/api/equipment-types/']
export const spellingRoutes: RouteSpec[] = [
  ...spellings.map((path) => ({ path, methods: ['GET'] })),
  ...['/api/workout-sets/', '/API/workout-sets', '/%61pi/workout-sets', '/auth/callback/', '/AUTH/callback'].map(
    (path) => ({ path, methods: path.includes('workout-sets') ? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] : ['GET'] }),
  ),
]

// Pages: GET only. Deep links must be server-rendered with the same structure.
export const pages = ['/', '/exercises', '/exercises?favourites=false', '/no-such-page']

// A method none of the routes registers, picked per route so it is always
// unsupported there.
export function unsupportedMethod(registered: string[]): string {
  return ['POST', 'PUT', 'PATCH', 'DELETE'].find((m) => !registered.includes(m)) ?? 'PURGE'
}

// HEAD and OPTIONS are requested on every route (404 at baseline: parity means
// they stay 404), plus the registered methods and one unsupported method.
export function methodsFor(route: RouteSpec): string[] {
  return [
    ...new Set([...route.methods, 'HEAD', 'OPTIONS', unsupportedMethod(route.methods), 'PURGE']),
  ]
}

// Differences that are understood, accepted and reported separately. Each is
// matched exactly (mode, request, fields and values); anything else still
// fails the run.
export interface KnownDeviation {
  mode: 'success' | 'error'
  id: string
  changes: Record<string, [baseline: unknown, candidate: unknown]>
  reason: string
}

export const knownDeviations: KnownDeviation[] = [
  {
    mode: 'success',
    id: 'GET main asset',
    changes: { 'cache-control': [null, 'public, max-age=31536000, immutable'] },
    reason:
      'Nitro 3 serves hashed assets with `immutable` from its own Node server. The Node preset is only the parity vehicle: the baseline gets `immutable` on Vercel from scripts/patch-vercel-cache.js, which the Vercel build check (gate 2/6) pins.',
  },
  {
    mode: 'error',
    id: 'GET /exercises?favourites=false',
    changes: { status: [200, 500] },
    reason:
      'Start 1.168 answers 500 when an SSR loader fails (here: the catalog API is down); the old Start answered 200 with the error boundary. Markup is identical. Not shimmed: it would hide real SSR failures from monitoring.',
  },
]
