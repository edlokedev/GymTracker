import { createFileRoute, notFound as pageNotFound } from '@tanstack/react-router'
import { type PrivateHandlerContext, privateMethod } from '../lib/api/define-private-route'
import { badRequest } from '../lib/api/errors'
import { workoutDetailsQueries } from '../lib/supabase/queries/workout-details'
import { isValidCalendarDate } from '../lib/utils/calendar'

// Aggregate route: returns every workout session the authenticated user has on
// a given date, each with its sets and computed totals. Identity comes from
// the Supabase session — no `userId` is accepted from the request.

export const getWorkoutDetails = async ({ supabase, url }: PrivateHandlerContext) => {
  const date = url.searchParams.get('date')
  if (!date) badRequest('date is required')
  if (!isValidCalendarDate(date as string)) badRequest('date must be a valid YYYY-MM-DD date')
  return workoutDetailsQueries.getByDate(supabase, date as string)
}

export const Route = createFileRoute('/api/workout-details')({
  // Page requests that reach this route (a method with no handler) 404, as before.
  beforeLoad: () => {
    throw pageNotFound()
  },
  server: {
    handlers: {
      GET: privateMethod(getWorkoutDetails),
    },
  },
})
