import { createFileRoute, notFound as pageNotFound } from '@tanstack/react-router'
import {
  CATALOG_CACHE_CONTROL,
  type PublicHandlerContext,
  publicMethod,
} from '../lib/api/define-public-route'
import { exerciseCatalogQueries } from '../lib/supabase/queries/exercise-catalog'

// Bare handler — exported so contract tests can invoke it with a stub
// Supabase client and bypass the TanStack route wrapper.
export const getEquipmentTypes = async ({ supabase }: PublicHandlerContext) =>
  exerciseCatalogQueries.listEquipmentTypes(supabase)

export const Route = createFileRoute('/api/equipment-types')({
  // Page requests that reach this route (a method with no handler) 404, as before.
  beforeLoad: () => {
    throw pageNotFound()
  },
  server: {
    handlers: {
      GET: publicMethod(getEquipmentTypes, { cacheControl: CATALOG_CACHE_CONTROL }),
    },
  },
})
