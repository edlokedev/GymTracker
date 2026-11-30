import { createFileRoute } from '@tanstack/react-router'
import { type PrivateHandlerContext, privateMethod } from '../lib/api/define-private-route'
import { workoutTemplateQueries } from '../lib/supabase/queries/workout-templates'

export const getNextWorkout = async ({ supabase }: PrivateHandlerContext) => {
  return workoutTemplateQueries.nextWorkout(supabase)
}

export const Route = createFileRoute('/api/next-workout')({
  server: {
    handlers: {
      GET: privateMethod(getNextWorkout),
    },
  },
})
