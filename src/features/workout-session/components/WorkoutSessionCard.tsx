import { Link } from '@tanstack/react-router'
import { DuplicateIcon, EditIcon } from '@/components/ui/ActionIcons'
import { TrashButton } from '@/components/ui/TrashButton'
import { isVideoWorkout, minutesBetween } from '@/features/video-workout/model'
import { OpenVideoLink, VideoMarker } from '@/features/workout-detail/VideoMarker'
import type { WorkoutSession } from '@/lib/types/database'
import { parseCalendarDate } from '@/lib/utils/calendar'

export interface WorkoutSessionCardProps {
  session: WorkoutSession
  isDuplicating: boolean
  isDeleting?: boolean
  onDuplicate: (sessionId: string) => void
  onDelete: (session: WorkoutSession) => void
  onClick: (session: WorkoutSession) => void
  /** Video Workouts open VideoWorkoutForm instead of the set editor / duplicate(). */
  onEditVideoWorkout?: (sessionId: string) => void
  onDuplicateVideoWorkout?: (sessionId: string) => void
}

export function WorkoutSessionCard({
  session,
  isDuplicating,
  isDeleting = false,
  onDuplicate,
  onDelete,
  onClick,
  onEditVideoWorkout,
  onDuplicateVideoWorkout,
}: WorkoutSessionCardProps) {
  const formatDate = (date: string | Date) => {
    const d = typeof date === 'string' ? parseCalendarDate(date) : date
    return d.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    })
  }

  const formatTime = (time: string | Date) =>
    new Date(time).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })

  const sessionLabel = session.name || 'workout'
  const isVideo = isVideoWorkout(session)
  const videoMinutes =
    isVideo && session.start_time && session.end_time
      ? minutesBetween(String(session.start_time), String(session.end_time))
      : null
  const editVideo = isVideo ? onEditVideoWorkout : undefined
  const duplicateVideo = isVideo ? onDuplicateVideoWorkout : undefined
  const editClasses =
    'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/40'

  return (
    <div
      onClick={() => onClick(session)}
      className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-gray-50 dark:bg-gray-700 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-600 transition-colors gap-4 sm:gap-0 cursor-pointer"
    >
      <div>
        <h4 className="flex items-center gap-1.5 font-medium text-gray-900 dark:text-white">
          {isVideo && <VideoMarker className="h-4 w-4" />}
          {session.name || `Workout ${formatDate(session.date)}`}
        </h4>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 sm:mt-0">
          {formatDate(session.date)}
          {session.start_time && <span>, {formatTime(session.start_time)}</span>}
          {session.end_time && (
            <span className="ml-2 text-green-600 dark:text-green-400">✓ Completed</span>
          )}
        </p>
        {isVideo && (
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3">
            {videoMinutes !== null && videoMinutes > 0 && (
              <span className="text-gray-600 text-sm dark:text-gray-400">{videoMinutes} min</span>
            )}
            <OpenVideoLink
              videoUrl={session.video_url ?? ''}
              className="-ml-3"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
        {session.location_name && (
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            📍 {session.location_name}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 sm:gap-3">
        {editVideo ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              editVideo(session.id)
            }}
            aria-label={`Edit ${sessionLabel}`}
            title={`Edit ${sessionLabel}`}
            className={editClasses}
          >
            <EditIcon className="h-5 w-5" />
          </button>
        ) : (
          <Link
            to="/workout"
            search={{ sessionId: session.id }}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Edit ${sessionLabel}`}
            title={`Edit ${sessionLabel}`}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-900/40"
          >
            <EditIcon className="h-5 w-5" />
            <span className="sr-only">Edit {sessionLabel}</span>
          </Link>
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            if (duplicateVideo) duplicateVideo(session.id)
            else onDuplicate(session.id)
          }}
          disabled={isDuplicating}
          aria-label={isDuplicating ? `Duplicating ${sessionLabel}` : `Duplicate ${sessionLabel}`}
          aria-busy={isDuplicating}
          title={isDuplicating ? `Duplicating ${sessionLabel}` : `Duplicate ${sessionLabel}`}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-purple-200 bg-purple-50 text-purple-700 transition-colors hover:bg-purple-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300 dark:hover:bg-purple-900/40"
        >
          <DuplicateIcon className={isDuplicating ? 'h-5 w-5 animate-pulse' : 'h-5 w-5'} />
          <span className="sr-only">
            {isDuplicating ? `Duplicating ${sessionLabel}` : `Duplicate ${sessionLabel}`}
          </span>
        </button>
        <TrashButton
          label={`Delete ${sessionLabel}`}
          onClick={(e) => {
            e.stopPropagation()
            onDelete(session)
          }}
          disabled={isDeleting || isDuplicating}
        />
      </div>
    </div>
  )
}
