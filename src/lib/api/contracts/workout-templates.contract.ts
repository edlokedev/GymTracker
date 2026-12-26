import { z } from 'zod'
import { catalogExerciseSchema } from './exercise.schema'
import { workoutSession } from './workout-session.schema'

const workoutTemplateExercise = z.object({
  id: z.string(),
  template_id: z.string(),
  exercise_id: z.string(),
  position: z.number(),
  target_sets: z.number().optional(),
  notes: z.string().optional(),
  created_at: z.string(),
})

const workoutTemplate = z.object({
  id: z.string(),
  user_id: z.string(),
  name: z.string(),
  notes: z.string().optional(),
  source_session_id: z.string().optional(),
  is_archived: z.boolean(),
  last_used_at: z.string().optional(),
  created_at: z.string(),
  updated_at: z.string(),
})

const workoutTemplateWithExercises = workoutTemplate.extend({
  exercises: z.array(
    z.object({
      templateExercise: workoutTemplateExercise,
      exercise: catalogExerciseSchema,
    }),
  ),
})

export const startFromTemplateResponse = z.object({
  session: workoutSession,
  template: workoutTemplateWithExercises,
})
