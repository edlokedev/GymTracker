import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { deleteWorkoutSession, duplicateWorkoutSession } from '@/features/workout-session/client'
import { invalidateWorkoutSessionData } from '@/lib/api/invalidate-workout-session-data'

interface UseWorkoutDetailActionsOptions {
  isOpen: boolean
  /** The selected session; changing it resets pending confirm and errors. */
  workoutId?: string
  onClose: () => void
  onWorkoutDeleted?: (workoutId: string) => void | Promise<void>
  onDuplicateWorkout?: (workoutId: string) => void | Promise<void>
  onDeleteWorkout?: (workoutId: string) => void | Promise<void>
}

export function useWorkoutDetailActions({
  isOpen,
  workoutId: selectedWorkoutId,
  onClose,
  onWorkoutDeleted,
  onDuplicateWorkout,
  onDeleteWorkout,
}: UseWorkoutDetailActionsOptions) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Invalidate the server views a session mutation touches when this hook runs
  // the mutation itself (the fallback path, e.g. from the calendar modal). When
  // a parent supplies onDeleteWorkout/onDuplicateWorkout it owns invalidation.
  // Both the fallback delete and the ordinary duplicate change workout_sets.
  const invalidateSessionViews = useCallback(() => {
    invalidateWorkoutSessionData(queryClient, { setsChanged: true })
  }, [queryClient])
  const [isDuplicating, setIsDuplicating] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // The id the confirm dialog was opened for, so a confirm can never delete a
  // different session than the one the user was asked about.
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null)
  const [duplicateError, setDuplicateError] = useState<string | null>(null)

  // Closing the modal or switching to another session drops transient action
  // state (pending confirm, errors).
  // biome-ignore lint/correctness/useExhaustiveDependencies: selectedWorkoutId is the reset trigger
  useEffect(() => {
    setIsDeleteDialogOpen(false)
    setDeleteTargetId(null)
    setDeleteError(null)
    setDuplicateError(null)
  }, [isOpen, selectedWorkoutId])

  const duplicateWorkout = useCallback(
    async (workoutId: string) => {
      setDuplicateError(null)
      setIsDuplicating(true)

      try {
        if (onDuplicateWorkout) {
          await onDuplicateWorkout(workoutId)
          onClose()
          return
        }

        const duplicatedWorkout = await duplicateWorkoutSession(workoutId)
        invalidateSessionViews()
        onClose()
        navigate({
          to: '/workout',
          search: { sessionId: duplicatedWorkout.id },
        })
      } catch (error) {
        console.error(error)
        setDuplicateError('Failed to duplicate workout')
      } finally {
        setIsDuplicating(false)
      }
    },
    [invalidateSessionViews, navigate, onClose, onDuplicateWorkout],
  )

  const requestDelete = useCallback((workoutId: string) => {
    setDeleteError(null)
    setDeleteTargetId(workoutId)
    setIsDeleteDialogOpen(true)
  }, [])

  const cancelDelete = useCallback(() => {
    setIsDeleteDialogOpen(false)
    setDeleteTargetId(null)
    setDeleteError(null)
  }, [])

  const confirmDelete = useCallback(async () => {
    if (!deleteTargetId) return
    const workoutId = deleteTargetId
    setDeleteError(null)
    setIsDeleting(true)

    try {
      if (onDeleteWorkout) {
        await onDeleteWorkout(workoutId)
      } else {
        await deleteWorkoutSession(workoutId)
        invalidateSessionViews()
      }

      await onWorkoutDeleted?.(workoutId)
      setIsDeleteDialogOpen(false)
      setDeleteTargetId(null)
      onClose()
    } catch (error) {
      console.error(error)
      setDeleteError('Failed to delete workout')
    } finally {
      setIsDeleting(false)
    }
  }, [deleteTargetId, invalidateSessionViews, onClose, onDeleteWorkout, onWorkoutDeleted])

  return {
    isDuplicating,
    isDeleting,
    isDeleteDialogOpen,
    deleteError,
    duplicateError,
    actions: {
      duplicateWorkout,
      requestDelete,
      cancelDelete,
      confirmDelete,
    },
  }
}
