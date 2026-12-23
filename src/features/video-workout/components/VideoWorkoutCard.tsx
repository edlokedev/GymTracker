import { minutesBetween, safeVideoHref } from '../model'

interface VideoWorkoutCardProps {
  name?: string
  videoUrl: string
  startTime: string
  endTime?: string
  onEdit: () => void
  onDelete: () => void
  onBack: () => void
}

const secondaryButton =
  'motion-press min-h-11 rounded-lg border border-gray-300 bg-white px-4 py-2 font-medium text-gray-700 text-sm transition-colors hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600'

// Read-only summary of a Video Workout, shown where the set editor would be.
// The link renders as an anchor only when it re-passes the protocol check.
export function VideoWorkoutCard({
  name,
  videoUrl,
  startTime,
  endTime,
  onEdit,
  onDelete,
  onBack,
}: VideoWorkoutCardProps) {
  const href = safeVideoHref(videoUrl)
  const minutes = endTime ? minutesBetween(startTime, endTime) : null

  return (
    <div className="motion-enter space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 sm:p-6">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="font-medium text-purple-700 text-xs uppercase tracking-wide dark:text-purple-300">
            Video workout
          </p>
          <h2 className="break-words font-bold text-gray-900 text-xl dark:text-white">
            {name?.trim() || 'Video workout'}
          </h2>
          {minutes !== null && minutes > 0 && (
            <p className="text-gray-600 text-sm dark:text-gray-400">{minutes} min</p>
          )}
        </div>
      </div>

      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="motion-press flex min-h-11 w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-2 font-semibold text-sm text-white transition-colors hover:bg-blue-700"
        >
          Open video
        </a>
      ) : (
        <p className="break-all text-gray-600 text-sm dark:text-gray-400">{videoUrl}</p>
      )}

      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
        <button type="button" onClick={onEdit} className={secondaryButton}>
          Edit
        </button>
        <button type="button" onClick={onBack} className={secondaryButton}>
          Back to history
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="motion-press min-h-11 rounded-lg border border-red-300 bg-white px-4 py-2 font-medium text-red-700 text-sm transition-colors hover:bg-red-50 dark:border-red-800 dark:bg-gray-800 dark:text-red-300 dark:hover:bg-red-950/30"
        >
          Delete
        </button>
      </div>
    </div>
  )
}
