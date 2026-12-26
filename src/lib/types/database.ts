// Database entity types
export interface Exercise {
  id: string
  name: string
  category_id: string
  tracking_type?: 'strength' | 'cardio' | 'timed'
  force?: 'push' | 'pull' | 'static' | null
  level?: 'beginner' | 'intermediate' | 'advanced' | 'expert'
  mechanic?: 'compound' | 'isolation' | null
  equipment?: string
  primary_muscles: string // JSON array as string
  secondary_muscles?: string // JSON array as string
  instructions?: string // JSON array as string
  images?: string // JSON array as string (legacy Free Exercise DB column; unused)
  gif_path?: string | null // absolute jsDelivr URL for the animated GIF
  preview_image_path?: string | null // absolute jsDelivr URL for the still preview
  is_custom?: boolean // true for user-created Custom Exercises (ADR-0004)
  created_at: Date
  updated_at: Date
}

export interface WorkoutSession {
  id: string
  user_id: string
  name?: string
  date: string // ISO date string (YYYY-MM-DD)
  start_time: string // ISO datetime string
  end_time?: string // ISO datetime string
  notes?: string
  location_name?: string
  video_url?: string | null // Video Link; non-null marks a Video Workout
  created_at: Date
  updated_at: Date
}

export interface WorkoutSet {
  id: string
  workout_id: string
  exercise_id: string
  set_number: number
  weight?: number
  reps?: number
  rest_time?: number // seconds
  notes?: string
  duration_seconds?: number
  distance_km?: number
  incline?: number
  speed_kmh?: number
  created_at: Date
  updated_at: Date
}

export interface WorkoutTemplateExercise {
  id: string
  template_id: string
  exercise_id: string
  position: number
  target_sets?: number
  notes?: string
  created_at: Date
}

export interface WorkoutTemplate {
  id: string
  user_id: string
  name: string
  notes?: string
  source_session_id?: string
  is_archived: boolean
  last_used_at?: string
  created_at: Date
  updated_at: Date
}

export interface WorkoutTemplateWithExercises extends WorkoutTemplate {
  exercises: {
    templateExercise: WorkoutTemplateExercise
    exercise: ExerciseWithParsedFields
  }[]
}

export type NextWorkoutRecommendationType = 'template' | 'starter'

export interface NextWorkoutRecommendation {
  type: NextWorkoutRecommendationType
  title: string
  reason: string
  ctaLabel: string
  templateId?: string
}

export interface NextWorkoutResponse {
  recommendation: NextWorkoutRecommendation
}

export interface StartFromTemplateResult {
  session: WorkoutSession
  template: WorkoutTemplateWithExercises
}

// API/Application types (with parsed JSON fields)
export interface ExerciseWithParsedFields
  extends Omit<Exercise, 'primary_muscles' | 'secondary_muscles' | 'instructions' | 'images'> {
  primary_muscles: string[]
  secondary_muscles: string[]
  instructions: string[]
  // Media URLs come straight from the catalog (already absolute jsDelivr URLs).
  // `gif_path` / `preview_image_path` are inherited from Exercise.
  category_name?: string // Joined from category table
}

export interface WorkoutWithDetails extends WorkoutSession {
  exercises: {
    exercise: {
      id: string
      name: string
      primary_muscles: string[]
      secondary_muscles: string[]
      instructions: string[]
      equipment: string
      category_id: string
      category_name: string
      tracking_type: 'strength' | 'cardio' | 'timed'
      force: 'push' | 'pull' | 'static' | null
      level: 'beginner' | 'intermediate' | 'advanced' | 'expert' | null
      mechanic: 'compound' | 'isolation' | null
      gif_path: string | null
      preview_image_path: string | null
      created_at: Date
      updated_at: Date
    }
    sets: WorkoutSet[]
  }[]
}

// Form/Input types
export interface WorkoutSessionInput {
  user_id: string
  name?: string
  date?: string
  notes?: string
  start_time?: string
  end_time?: string
  location_name?: string | null
  video_url?: string | null
}

export interface WorkoutSetInput {
  workout_id: string
  exercise_id: string
  set_order: number // maps to set_number in database
  // null = clear the stored value (update only); undefined = leave untouched
  reps?: number | null
  weight?: number | null // weight in kg
  rest_time?: number | null
  notes?: string | null
  duration_seconds?: number | null
  distance_km?: number | null
  incline?: number | null
  speed_kmh?: number | null
}

// Database operation result types
export interface PaginatedResult<T> {
  data: T[]
  total: number
  page: number
  limit: number
  hasMore: boolean
}
