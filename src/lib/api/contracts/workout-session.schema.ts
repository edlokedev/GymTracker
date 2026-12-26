import { z } from 'zod'

// WorkoutSession on the wire. Dates serialize to ISO strings via JSON.stringify.
export const workoutSession = z.object({
  id: z.string(),
  user_id: z.string(),
  name: z.string().optional(),
  date: z.string(),
  start_time: z.string(),
  end_time: z.string().optional(),
  notes: z.string().optional(),
  location_name: z.string().optional(),
  video_url: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})
