export interface WorkoutCalendarData {
  date: string // ISO date string
  hasWorkout: boolean
  workoutCount: number
  totalSets: number
  totalVolume: number // in kg
  exerciseCount: number
  sessionIds: string[]
  intensity: 'light' | 'moderate' | 'intense'
  duration?: number // in minutes
  hasVideoWorkout: boolean // a Video Workout is logged that day (no link: a day can hold two)
}

export interface CalendarDataRequest {
  startDate: string // ISO date string
  endDate: string // ISO date string
  includeDetails?: boolean
}

export interface CalendarSummary {
  totalWorkouts: number
  totalVolume: number // in kg
  averageWorkoutsPerWeek: number
  longestStreak: number
  currentStreak: number
  lastWorkoutDate: string | null
  workoutsThisMonth: number
}

export interface CalendarDataPayload {
  workouts: WorkoutCalendarData[]
  summary: CalendarSummary
  dateRange: {
    start: string
    end: string
  }
}

// Envelope shape returned by /api/calendar-data. The summary and dateRange
// now live INSIDE `data` so the uniform success envelope can emit them; what
// used to be the top-level `data: WorkoutCalendarData[]` array is now
// `data.workouts`.
export interface CalendarDataResponse {
  success: boolean
  data: CalendarDataPayload
  error?: string
}

export interface WorkoutDetailRequest {
  date: string // ISO date string
}

export interface WorkoutDetailResponse {
  success: boolean
  data: WorkoutSessionWithSets[]
  error?: string
}

export interface WorkoutSessionWithSets {
  id: string
  userId: string
  name?: string // Video Workout title (and ordinary session name)
  videoUrl?: string // Video Link; present marks a Video Workout
  date: string
  duration?: number
  notes?: string
  locationName?: string
  sets: WorkoutSet[]
  totalVolume: number
  exerciseCount: number
}

export interface WorkoutSet {
  id: string
  sessionId: string
  exerciseId: string
  setNumber: number
  reps: number
  weight: number
  restTime?: number
  notes?: string
  exerciseName?: string
  durationSeconds?: number
  distanceKm?: number
  incline?: number
  speedKmh?: number
}

export interface CalendarState {
  // Date States
  currentDate: Date
  selectedDate: Date | null
  dateRange: {
    start: Date
    end: Date
  }

  // Data States
  workoutData: WorkoutCalendarData[]
  selectedWorkout: WorkoutSessionWithSets | null
  /** Every session on the selected day (the switcher shows when > 1). */
  daySessions: WorkoutSessionWithSets[]
  selectedSessionId: string | null
  isLoading: boolean
  error: string | null

  // UI States
  isModalOpen: boolean
  calendarView: 'month' | 'rolling'

  // Stats States
  summaryStats: {
    totalWorkouts: number
    totalVolume: number
    averageWorkoutsPerWeek: number
    longestStreak: number
    currentStreak: number
    lastWorkoutDate: string | null
    workoutsThisMonth: number
  }
}

// ilamy Calendar Event Interface
export interface WorkoutEvent {
  id: string
  title: string
  start: Date
  end: Date
  allDay: boolean
  color?: string
  backgroundColor?: string
  borderColor?: string
  textColor?: string
  data: {
    workoutCount: number
    totalSets: number
    totalVolume: number
    exerciseCount: number
    intensity: 'light' | 'moderate' | 'intense'
    sessionIds: string[]
    duration?: number
  }
}
