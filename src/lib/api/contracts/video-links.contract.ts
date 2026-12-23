import { z } from 'zod'
import { defineContract } from '../define-contract'

// GET /api/video-links
// The authenticated user's past Video Links (latest workout first, one entry
// per link, up to 50), used to suggest a repeat video in the Video Workout form.
export const videoLinksContract = defineContract({
  path: '/api/video-links',
  methods: {
    GET: {
      query: z.object({}),
      response: z.array(
        z.object({
          videoUrl: z.string(),
          name: z.string(),
          durationMinutes: z.number(),
          locationName: z.string().nullable(),
        }),
      ),
    },
  },
})
