import { createFileRoute } from '@tanstack/react-router'
import {
  CATALOG_CACHE_CONTROL,
  type PublicHandlerContext,
  publicMethod,
} from '../lib/api/define-public-route'
import { exerciseCatalogQueries } from '../lib/supabase/queries/exercise-catalog'

export const getMuscleGroups = async ({ supabase }: PublicHandlerContext) =>
  exerciseCatalogQueries.listMuscleGroups(supabase)

export const Route = createFileRoute('/api/muscle-groups')({
  server: {
    handlers: {
      GET: publicMethod(getMuscleGroups, { cacheControl: CATALOG_CACHE_CONTROL }),
    },
  },
})
