export type LogWorkoutKind = 'gym' | 'video'

export const LOG_WORKOUT_KIND_KEY = 'gymmie.logWorkoutKind'

// Per-device preference; storage can be missing (SSR) or blocked (private mode).
export function readLogWorkoutKind(): LogWorkoutKind {
  try {
    return localStorage.getItem(LOG_WORKOUT_KIND_KEY) === 'video' ? 'video' : 'gym'
  } catch {
    return 'gym'
  }
}

export function writeLogWorkoutKind(kind: LogWorkoutKind): void {
  try {
    localStorage.setItem(LOG_WORKOUT_KIND_KEY, kind)
  } catch {
    // Preference is best-effort.
  }
}
