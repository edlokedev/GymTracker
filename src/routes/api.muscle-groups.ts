import { createFileRoute, notFound as pageNotFound } from '@tanstack/react-router'
import {
  CATALOG_CACHE_CONTROL,
  type PublicHandlerContext,
  publicMethod,
} from '../lib/api/define-public-route'
import { exerciseCatalogQueries } from '../lib/supabase/queries/exercise-catalog'

export const getMuscleGroups = async ({ supabase }: PublicHandlerContext) =>
  exerciseCatalogQueries.listMuscleGroups(supabase)

export const Route = createFileRoute('/api/muscle-groups')({
  // Page requests that reach this route (a method with no handler) 404, as before.
  beforeLoad: () => {
    throw pageNotFound()
  },
  server: {
    handlers: {
      GET: publicMethod(getMuscleGroups, { cacheControl: CATALOG_CACHE_CONTROL }),
    },
  },
})
