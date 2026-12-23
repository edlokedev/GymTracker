import { createFileRoute, notFound as pageNotFound } from '@tanstack/react-router'
import { type PrivateHandlerContext, privateMethod } from '../lib/api/define-private-route'
import { workoutSessionQueries } from '../lib/supabase/queries/workout-sessions'

// GET /api/video-links
// The authenticated user's past Video Links, newest workout first, one entry
// per link, up to 50. Used to suggest a repeat video in the Video Workout form.
// A private link may carry an unlisted id: response is Cache-Control private, no-store.
export const getVideoLinks = async ({ supabase }: PrivateHandlerContext) => {
  return workoutSessionQueries.listVideoLinks(supabase)
}

export const Route = createFileRoute('/api/video-links')({
  // Page requests that reach this route (a method with no handler) 404, as before.
  beforeLoad: () => {
    throw pageNotFound()
  },
  server: {
    handlers: {
      GET: privateMethod(getVideoLinks, {
        extraHeaders: { 'Cache-Control': 'private, no-store' },
      }),
    },
  },
})
