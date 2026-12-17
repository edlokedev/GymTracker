import { queryOptions } from '@tanstack/react-query'
import { readApiData } from '@/lib/api'
import { queryKeys } from '@/lib/api/query-keys'
import type { WorkoutSession } from '@/lib/types/database'

/** A past Video Workout, deduped by link, offered as a suggestion in the form. */
export interface VideoLinkSuggestion {
  videoUrl: string
  name: string
  durationMinutes: number
  locationName: string | null
}

export interface LogVideoWorkoutInput {
  name: string
  video_url: string
  /** Offset-qualified ISO. The server derives `date` from `start_time`; never send one. */
  start_time: string
  end_time: string
  location_name?: string
  notes?: string
}

/** Only the fields that changed; untouched time fields must be omitted. */
export type UpdateVideoWorkoutPatch = Partial<
  Omit<LogVideoWorkoutInput, 'location_name'> & { location_name: string | null }
>

/** Suggestions for the Video Workout form, user-scoped. */
export function videoLinksOptions(userId: string) {
  return queryOptions({
    queryKey: queryKeys.videoWorkouts.links(userId),
    queryFn: async (): Promise<VideoLinkSuggestion[]> => {
      const response = await fetch('/api/video-links')
      return readApiData(response, `Failed to load past videos: ${response.status}`)
    },
  })
}

export async function logVideoWorkout(input: LogVideoWorkoutInput): Promise<WorkoutSession> {
  const response = await fetch('/api/workout-sessions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return readApiData(response, `Failed to log video workout: ${response.status}`)
}

export async function updateVideoWorkout(
  id: string,
  patch: UpdateVideoWorkoutPatch,
): Promise<WorkoutSession> {
  const response = await fetch(`/api/workout-sessions?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  return readApiData(response, `Failed to update video workout: ${response.status}`)
}
