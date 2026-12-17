import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { InlineError } from '@/components/ui/InlineError'
import { WorkoutDetailModal } from '@/features/calendar/components/WorkoutDetailModal'
import {
  VideoWorkoutForm,
  type VideoWorkoutFormMode,
} from '@/features/video-workout/components/VideoWorkoutForm'
import { locationNamesOptions } from '@/features/workout-session/client'
import { WorkoutSessionCard } from '@/features/workout-session/components/WorkoutSessionCard'
import type { useWorkoutHistory } from '../useWorkoutHistory'

type WorkoutHistory = ReturnType<typeof useWorkoutHistory>

interface WorkoutHistoryListProps {
  history: WorkoutHistory
  emptyTitle: string
  emptyDescription?: string
  emptyActionLabel: string
  showLoadMore?: boolean
}

export function WorkoutHistoryList({
  history,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  showLoadMore = false,
}: WorkoutHistoryListProps) {
  const {
    sessions,
    isLoading,
    hasMore,
    error,
    duplicatingId,
    deletingId,
    duplicateError,
    deleteCandidate,
    deleteCandidateLabel,
    deleteError,
    isModalOpen,
    isModalLoading,
    selectedWorkout,
    selectedDate,
    locationFilter,
    actions,
  } = history

  // Shared Query data: a location first entered on a Video Workout reaches this
  // mounted list through the shared invalidation, no manual refetch.
  const { data: availableLocations = [] } = useQuery(locationNamesOptions())

  // Video Workouts edit/duplicate through VideoWorkoutForm, hosted here. The
  // detail modal is already closed when it opens (no stacked dialogs).
  const [videoForm, setVideoForm] = useState<{
    mode: VideoWorkoutFormMode
    sessionId: string
  } | null>(null)
  const editVideo = (sessionId: string) => setVideoForm({ mode: 'edit', sessionId })
  const duplicateVideo = (sessionId: string) => setVideoForm({ mode: 'duplicate', sessionId })

  return (
    <>
      {/* Duplicate errors surface here (list-level), never in the delete
          ConfirmDialog — each mutation carries its own error now. */}
      <InlineError message={error || duplicateError} className="mb-4" />

      {availableLocations.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            onClick={() => actions.filterByLocation(undefined)}
            className={`min-h-9 rounded-full px-3 py-1 text-sm font-medium transition-colors ${
              locationFilter === undefined
                ? 'bg-blue-600 text-white'
                : 'border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700'
            }`}
          >
            All
          </button>
          {availableLocations.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => actions.filterByLocation(locationFilter === name ? undefined : name)}
              className={`min-h-9 rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                locationFilter === name
                  ? 'bg-blue-600 text-white'
                  : 'border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-700'
              }`}
            >
              📍 {name}
            </button>
          ))}
        </div>
      )}

      {sessions.length === 0 && !isLoading ? (
        <div className="text-center py-12">
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">{emptyTitle}</h3>
          {emptyDescription && (
            <p className="text-gray-600 dark:text-gray-400 mb-4">{emptyDescription}</p>
          )}
          <Link
            to="/workout"
            className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 py-2 text-white transition-colors hover:bg-blue-700"
          >
            {emptyActionLabel}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {sessions.map((session) => (
            <WorkoutSessionCard
              key={session.id}
              session={session}
              isDuplicating={duplicatingId === session.id}
              isDeleting={deletingId === session.id}
              onDuplicate={actions.duplicateSession}
              onDelete={actions.requestDelete}
              onClick={actions.openWorkoutDetails}
              onEditVideoWorkout={editVideo}
              onDuplicateVideoWorkout={duplicateVideo}
            />
          ))}
        </div>
      )}

      {isLoading && (
        <div className="text-center py-6">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
        </div>
      )}

      {showLoadMore && !isLoading && hasMore && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={actions.loadMore}
            className="min-h-11 rounded-full border border-blue-600 px-6 py-2 font-medium text-blue-600 transition-colors hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-900/20"
          >
            Load More
          </button>
        </div>
      )}

      <WorkoutDetailModal
        isOpen={isModalOpen}
        onClose={actions.closeDetailModal}
        workout={selectedWorkout}
        selectedDate={selectedDate}
        isLoading={isModalLoading}
        onWorkoutDeleted={actions.removeDeletedSession}
        onDuplicateWorkout={(workoutId) => void actions.duplicateSession(workoutId)}
        onDeleteWorkout={actions.deleteSession}
        onLocationUpdated={actions.updateSessionLocation}
        onEditVideoWorkout={editVideo}
        onDuplicateVideoWorkout={duplicateVideo}
      />

      {videoForm && (
        <VideoWorkoutForm
          open
          mode={videoForm.mode}
          sessionId={videoForm.sessionId}
          onClose={() => setVideoForm(null)}
          onSaved={({ date, previousDate }) => {
            // A date edit moves the session in the list; close its stale detail
            // explicitly instead of relying on the list effect.
            if (previousDate && previousDate !== date) actions.clearSelectedWorkout()
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteCandidate)}
        title="Delete Workout"
        description={`Delete "${deleteCandidateLabel}"? This will permanently remove the workout and all of its sets.`}
        confirmLabel={deletingId ? 'Deleting...' : 'Delete Workout'}
        isConfirming={Boolean(deletingId)}
        onConfirm={actions.confirmDelete}
        onCancel={actions.cancelDelete}
      >
        <InlineError message={deleteError} />
      </ConfirmDialog>
    </>
  )
}
