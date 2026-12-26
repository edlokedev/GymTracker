import { readApiData } from '@/lib/api'
import type { WorkoutSession } from '@/lib/types/database'

export async function updateWorkoutSessionLocation(
  id: string,
  locationName: string | null,
): Promise<WorkoutSession> {
  const response = await fetch(`/api/workout-sessions?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ location_name: locationName }),
  })
  return readApiData(response, `Failed to update location: ${response.status}`)
}
