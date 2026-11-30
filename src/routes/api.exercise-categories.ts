import { createFileRoute, notFound as pageNotFound } from '@tanstack/react-router'
import {
  CATALOG_CACHE_CONTROL,
  type PublicHandlerContext,
  publicMethod,
} from '../lib/api/define-public-route'
import { exerciseCatalogQueries } from '../lib/supabase/queries/exercise-catalog'

export const getExerciseCategories = async ({ supabase }: PublicHandlerContext) =>
  exerciseCatalogQueries.listCategories(supabase)

export const Route = createFileRoute('/api/exercise-categories')({
  // Page requests that reach this route (a method with no handler) 404, as before.
  beforeLoad: () => {
    throw pageNotFound()
  },
  server: {
    handlers: {
      GET: publicMethod(getExerciseCategories, { cacheControl: CATALOG_CACHE_CONTROL }),
    },
  },
})
