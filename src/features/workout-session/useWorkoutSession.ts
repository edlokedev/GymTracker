import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isVideoWorkout } from '@/features/video-workout/model'
import { invalidateWorkoutSessionData } from '@/lib/api/invalidate-workout-session-data'
import { queryKeys } from '@/lib/api/query-keys'
import type {
  ExerciseWithParsedFields,
  WorkoutSession,
  WorkoutSet,
  WorkoutSetInput,
} from '@/lib/types/database'
import { getLocalCalendarDate } from '@/lib/utils/calendar'
import {
  changeExerciseSets,
  completeWorkoutSession,
  createWorkoutSession,
  createWorkoutSet,
  deleteWorkoutSession,
  deleteWorkoutSet,
  removeExerciseSets,
  startWorkoutSessionFromTemplate,
  updateWorkoutSession,
  updateWorkoutSet,
  type WorkoutSessionWriteInput,
  type WorkoutSetHistoryItem,
  workoutSessionDetailOptions,
  workoutSetHistoryOptions,
} from './client'
import {
  addExerciseToWorkout,
  appendSetToExercise,
  type ExerciseInWorkout,
  getActiveExerciseId,
  getNextSetNumber,
  getSessionDuration,
  getTotalSets,
  getTotalVolume,
  hasExerciseInWorkout,
  mapWorkoutDetailsToExercises,
  mapWorkoutTemplateToExercises,
  removeExerciseFromWorkout,
  removeSetFromExercise,
  replaceExerciseInWorkout,
  replaceSetInExercise,
  type SaveStatus,
} from './model'

type WorkoutCommandStatus = 'idle' | 'running' | 'success' | 'error'

interface UseWorkoutSessionOptions {
  existingSession?: WorkoutSession
  // The id the route asked for (?sessionId=). The scaffold session arrives a tick
  // later, so a requested-but-unseeded id must read as loading, never as new.
  requestedSessionId?: string
  initialTemplateId?: string
  onSessionSave?: (session: WorkoutSession) => void
  onSessionComplete?: (session: WorkoutSession) => void
  onSessionDelete?: (sessionId: string) => void | Promise<void>
}

function todayString(): string {
  return getLocalCalendarDate()
}

function nowISOString(): string {
  return new Date().toISOString()
}

function commandErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export type WorkoutDetailStatus = 'new' | 'local' | 'loading' | 'error' | 'ready'

export function useWorkoutSession({
  existingSession,
  requestedSessionId,
  initialTemplateId,
  onSessionSave,
  onSessionComplete,
  onSessionDelete,
}: UseWorkoutSessionOptions) {
  const queryClient = useQueryClient()
  const existingSessionId = existingSession?.id
  const [session, setSession] = useState<WorkoutSession | null>(existingSession || null)
  const [exercises, setExercises] = useState<ExerciseInWorkout[]>([])
  const [sessionName, setSessionName] = useState(existingSession?.name || '')
  const [sessionNotes, setSessionNotes] = useState(existingSession?.notes || '')
  const [sessionLocation, setSessionLocation] = useState(existingSession?.location_name || '')
  const [sessionDate, setSessionDate] = useState(existingSession?.date || todayString())
  const [selectedExercise, setSelectedExercise] = useState<ExerciseWithParsedFields | null>(null)
  const [activeExerciseId, setActiveExerciseId] = useState<string | null>(null)
  const [sessionStartTime, setSessionStartTime] = useState(
    existingSession?.start_time || nowISOString(),
  )
  // Id of the session whose name/notes/location/date fields hold real values:
  // one created here, or one whose detail has been fetched. A session opened by
  // id starts as a scaffold (today's date, no name) and must not be saved until
  // then, or the scaffold overwrites the stored workout (issue #0025).
  const [loadedSessionId, setLoadedSessionId] = useState<string | null>(null)
  // Id of a session created in this hook (manual or template start). Unlike
  // loadedSessionId it is NOT set by the detail-seed path, so it tells a session
  // made here (nothing to load) from one opened by id.
  const [createdHereSessionId, setCreatedHereSessionId] = useState<string | null>(null)
  // Id of a session deleted here: its URL id and cached detail outlive the reset,
  // so it must read as new (not loading) and never be refetched.
  const [closedSessionId, setClosedSessionId] = useState<string | null>(null)
  const closedWasVideoRef = useRef(false)
  const [commandStatus, setCommandStatus] = useState<WorkoutCommandStatus>('idle')
  const [commandError, setCommandError] = useState<string | null>(null)
  const [lastPerformanceByExerciseId, setLastPerformanceByExerciseId] = useState<
    Record<string, WorkoutSet | undefined>
  >({})
  // `saveStatus` is derived from the save mutation for saving/error; 'saved'
  // lingers briefly (UX) via the single cleaned-up timer below.
  const [saveStatusOverride, setSaveStatusOverride] = useState<SaveStatus | null>(null)
  const startedTemplateIdRef = useRef<string | null>(null)
  // Track whether the user explicitly changed date / start time, so startSession
  // can recompute "now" at submit time (a page left open across midnight must not
  // log yesterday's date or a stale start timestamp).
  const userEditedDateRef = useRef(false)
  const userEditedStartTimeRef = useRef(false)
  // Single UX timer for the lingering "Saved ✓" / transient error, cleaned up on
  // unmount and re-arm. Replaces the three previously-uncleared setTimeouts.
  const saveStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const beginCommand = useCallback(() => {
    setCommandStatus('running')
    setCommandError(null)
  }, [])

  const finishCommand = useCallback(() => {
    setCommandStatus('success')
  }, [])

  const failCommand = useCallback((error: unknown, fallback: string) => {
    setCommandStatus('error')
    setCommandError(commandErrorMessage(error, fallback))
  }, [])

  const clearCommandError = useCallback(() => {
    setCommandError(null)
    setCommandStatus('idle')
  }, [])

  const armSaveStatus = useCallback((status: SaveStatus, clearAfterMs: number) => {
    setSaveStatusOverride(status)
    if (saveStatusTimerRef.current) clearTimeout(saveStatusTimerRef.current)
    saveStatusTimerRef.current = setTimeout(() => {
      setSaveStatusOverride(null)
      saveStatusTimerRef.current = null
    }, clearAfterMs)
  }, [])

  // Clear the lingering save-status timer on unmount so it never fires against a
  // deleted session.
  useEffect(() => {
    return () => {
      if (saveStatusTimerRef.current) clearTimeout(saveStatusTimerRef.current)
    }
  }, [])

  const resetSession = useCallback(() => {
    setSession(null)
    setLoadedSessionId(null)
    setCreatedHereSessionId(null)
    setExercises([])
    setSessionName('')
    setSessionNotes('')
    setSessionLocation('')
    setSessionDate(todayString())
    setSelectedExercise(null)
    setActiveExerciseId(null)
    setSessionStartTime(nowISOString())
    setSaveStatusOverride(null)
    setCommandStatus('idle')
    setCommandError(null)
    setLastPerformanceByExerciseId({})
    userEditedDateRef.current = false
    userEditedStartTimeRef.current = false
  }, [])

  const mapHistoryItemToWorkoutSet = useCallback(
    (exerciseId: string, item: WorkoutSetHistoryItem): WorkoutSet => ({
      id: item.id,
      workout_id: '',
      exercise_id: exerciseId,
      set_number: item.set_number,
      reps: item.reps > 0 ? item.reps : undefined,
      weight: item.weight >= 0 ? item.weight : undefined,
      duration_seconds: item.duration_seconds,
      distance_km: item.distance_km,
      incline: item.incline,
      speed_kmh: item.speed_kmh,
      created_at: new Date(`${item.session_date}T00:00:00.000Z`),
      updated_at: new Date(`${item.session_date}T00:00:00.000Z`),
    }),
    [],
  )

  // Fetch (through Query — cached + deduped) the last logged set for one
  // exercise and merge it into the prefill map. Merging is keyed by exercise id,
  // so it is idempotent and race-safe: a result that arrives after a session
  // switch is still the correct last-performance for that exercise. This is why
  // the old `prefillRequestRef` monotonic token is gone (ADR-0007, Phase 4).
  const loadLastPerformanceDefaults = useCallback(
    async (exerciseId: string) => {
      try {
        const [lastSet] = await queryClient.fetchQuery(workoutSetHistoryOptions(exerciseId, 1))
        if (!lastSet) return

        setLastPerformanceByExerciseId((current) => ({
          ...current,
          [exerciseId]: mapHistoryItemToWorkoutSet(exerciseId, lastSet),
        }))
      } catch (error) {
        console.error('Failed to load last performance defaults:', error)
      }
    },
    [mapHistoryItemToWorkoutSet, queryClient],
  )

  // Batch variant: load last-performance defaults for several exercises at once
  // (used when starting from a saved workout/template or resuming a session,
  // where exercises are added without going through addExercise). Each fetch
  // flows through Query keyed by exercise id, and the merge stays keyed by
  // exercise id — last-request-wins per exercise, no monotonic token needed.
  const loadLastPerformanceDefaultsForExercises = useCallback(
    async (exerciseIds: string[]) => {
      const uniqueIds = [...new Set(exerciseIds)].filter(Boolean)
      if (uniqueIds.length === 0) return

      const results = await Promise.allSettled(
        uniqueIds.map(async (id) => {
          const [lastSet] = await queryClient.fetchQuery(workoutSetHistoryOptions(id, 1))
          return lastSet ? ([id, mapHistoryItemToWorkoutSet(id, lastSet)] as const) : null
        }),
      )

      const merged: Record<string, WorkoutSet> = {}
      for (const result of results) {
        if (result.status === 'fulfilled' && result.value) {
          merged[result.value[0]] = result.value[1]
        }
      }
      if (Object.keys(merged).length === 0) return

      setLastPerformanceByExerciseId((current) => ({ ...current, ...merged }))
    },
    [mapHistoryItemToWorkoutSet, queryClient],
  )

  // Active-session bootstrap → query (ADR-0007, Phase 4). Query owns the server
  // read; the effect below seeds the local in-flight editing state from it.
  // Also enabled for a requested id whose scaffold has not arrived yet, so a
  // deep-linked Video Workout can resolve before the route seeds the session.
  const detailSessionId = existingSessionId ?? requestedSessionId
  const detailQuery = useQuery({
    ...workoutSessionDetailOptions(detailSessionId ?? ''),
    enabled: Boolean(detailSessionId) && closedSessionId !== detailSessionId,
  })

  // Forget a closed id once the route moves to another session; drop a deleted
  // Video Workout's cached detail only after the query is disabled, so the still
  // mounted observer cannot refetch it.
  useEffect(() => {
    if (!closedSessionId) return
    if (detailSessionId !== closedSessionId) {
      setClosedSessionId(null)
      return
    }
    if (closedWasVideoRef.current) {
      queryClient.removeQueries({
        queryKey: queryKeys.workoutSessions.editorDetail(closedSessionId),
      })
    }
  }, [closedSessionId, detailSessionId, queryClient])

  // Seed local editing state from the bootstrap query once its data arrives for
  // the current session. Guarded by the loaded session id so re-renders (or a
  // background refetch) don't stomp in-progress edits.
  const seededSessionIdRef = useRef<string | null>(null)
  // Set once the user edits the in-flight exercise list (add/remove/save/change),
  // so a late-arriving bootstrap seed never stomps their exercises. Reset on
  // session switch. This is the local-editing-wins half of "Query owns server
  // sync, local state owns in-flight editing". It does not hold back the
  // metadata fields, which cannot be edited meaningfully before they load.
  const userEditedExercisesRef = useRef(false)
  // The detail query is keyed by the requested session id, so its data is the
  // response for *this* session even if the payload's own id differs (e.g. a
  // detail endpoint that returns the day's sessions). Seed once per requested id.
  const detailFetchStatus = detailQuery.fetchStatus
  const loadedDetail =
    detailQuery.isSuccess && detailFetchStatus === 'idle' ? detailQuery.data : undefined
  useEffect(() => {
    if (!existingSessionId) return
    if (!loadedDetail) return
    if (seededSessionIdRef.current === existingSessionId) return
    seededSessionIdRef.current = existingSessionId

    // A session created in this hook already holds its real metadata; only a
    // session opened by id needs it seeded from the detail.
    if (loadedSessionId !== existingSessionId) {
      setSession(loadedDetail)
      setSessionName(loadedDetail.name || '')
      setSessionNotes(loadedDetail.notes || '')
      setSessionLocation(loadedDetail.location_name || '')
      setSessionDate(loadedDetail.date)
      setSessionStartTime(loadedDetail.start_time)
      setLoadedSessionId(existingSessionId)
    }

    if (userEditedExercisesRef.current) return
    const loadedExercises = mapWorkoutDetailsToExercises(loadedDetail)
    setExercises(loadedExercises)
    setActiveExerciseId((currentActiveExerciseId) =>
      getActiveExerciseId(loadedExercises, currentActiveExerciseId),
    )
    // Prefill last-performance only for exercises with no in-session sets —
    // exercises that already have sets prefill from their last logged set
    // (previousSet wins over lastPerformance), so fetching history for them
    // would be wasted requests.
    void loadLastPerformanceDefaultsForExercises(
      loadedExercises
        .filter((exercise) => exercise.sets.length === 0)
        .map((exercise) => exercise.exercise.id),
    )
  }, [existingSessionId, loadedDetail, loadedSessionId, loadLastPerformanceDefaultsForExercises])

  const detailStatus = ((): WorkoutDetailStatus => {
    if (session && session.id === createdHereSessionId) return 'local'
    if (!detailSessionId) return 'new'
    if (!session && closedSessionId === detailSessionId) return 'new'
    // A Video Workout card needs only the detail; an ordinary session is ready once
    // its seed has run, so a stale cached detail refetching still reads as loading.
    if (
      detailQuery.data &&
      (isVideoWorkout(detailQuery.data) || loadedSessionId === detailSessionId)
    ) {
      return 'ready'
    }
    return detailQuery.isError ? 'error' : 'loading'
  })()
  const retryDetail = useCallback(() => {
    void detailQuery.refetch()
  }, [detailQuery.refetch])

  // A session opened by id that fails to load must say so: without this the
  // editor shows an empty workout that can never be saved (issue #0025).
  const detailError = detailQuery.error
  useEffect(() => {
    if (!detailError || loadedSessionId === existingSessionId) return
    failCommand(detailError, 'Failed to load workout')
  }, [detailError, existingSessionId, failCommand, loadedSessionId])

  // On a session switch: with no existing session, reset; with one, eagerly seed
  // `session` from the prop (its id is the requested id) so consumers see the new
  // session id immediately — the bootstrap query then refines the full detail.
  // Guarded by seededSessionIdRef so the eager prop-seed runs once per switch and
  // doesn't stomp in-flight edits on unrelated re-renders.
  // biome-ignore lint/correctness/useExhaustiveDependencies: session?.id is only an early-return guard; the effect keys off existingSessionId (the requested id), not session state — adding session would re-run it on every save.
  useEffect(() => {
    if (!existingSessionId) {
      seededSessionIdRef.current = null
      userEditedExercisesRef.current = false
      resetSession()
      return
    }
    if (seededSessionIdRef.current === existingSessionId) return
    if (session?.id === existingSessionId) return
    // New session requested: allow the bootstrap seed to repopulate.
    userEditedExercisesRef.current = false
    setSession(existingSession ?? null)
    setSessionName(existingSession?.name || '')
    setSessionNotes(existingSession?.notes || '')
    setSessionLocation(existingSession?.location_name || '')
    setSessionDate(existingSession?.date || todayString())
    setSessionStartTime(existingSession?.start_time || nowISOString())
    // Exercises / active / last-performance are refreshed by the bootstrap query
    // seed below (not cleared here) to avoid an empty-list flash between the
    // eager id swap and the detail arriving.
  }, [existingSessionId, existingSession, resetSession])

  // The mounted detail query for the active session is the exception: its data
  // is only a one-time seed (local state owns editing), so a refetch would be a
  // wasted full-session GET per write. The helper still marks it stale
  // (refetchType none) so a later visit, e.g. from History, refetches.
  const invalidateSessionViews = useCallback(
    ({ withSets }: { withSets: boolean }) =>
      invalidateWorkoutSessionData(queryClient, {
        setsChanged: withSets,
        keepEditorDetailId: existingSessionId,
      }),
    [existingSessionId, queryClient],
  )

  // --- Session lifecycle mutations ---

  const createSessionMutation = useMutation({
    mutationFn: (data: WorkoutSessionWriteInput) => createWorkoutSession(data),
    onSuccess: (newSession) => {
      setSession(newSession)
      setLoadedSessionId(newSession.id)
      setCreatedHereSessionId(newSession.id)
      setSessionDate(newSession.date)
      setSessionStartTime(newSession.start_time)
      onSessionSave?.(newSession)
      invalidateSessionViews({ withSets: false })
    },
  })

  const startSession = useCallback(async () => {
    beginCommand()

    // Recompute "now" at submit time unless the user explicitly set them — a
    // page mounted before midnight must not log yesterday's date / a stale start.
    const dateToUse = userEditedDateRef.current ? sessionDate : getLocalCalendarDate()
    const startTimeToUse = userEditedStartTimeRef.current ? sessionStartTime : nowISOString()

    const sessionData: WorkoutSessionWriteInput = {
      name: sessionName.trim() || undefined,
      date: dateToUse,
      notes: sessionNotes.trim() || undefined,
      start_time: startTimeToUse,
      location_name: sessionLocation.trim() || undefined,
    }

    try {
      await createSessionMutation.mutateAsync(sessionData)
      finishCommand()
    } catch (error) {
      console.error('Failed to start session:', error)
      failCommand(error, 'Failed to start workout session')
    }
  }, [
    beginCommand,
    createSessionMutation,
    failCommand,
    finishCommand,
    sessionDate,
    sessionLocation,
    sessionName,
    sessionNotes,
    sessionStartTime,
  ])

  const startFromTemplateMutation = useMutation({
    mutationFn: (templateId: string) => startWorkoutSessionFromTemplate(templateId),
    onSuccess: (result) => {
      const plannedExercises = mapWorkoutTemplateToExercises(result.template)
      setSession(result.session)
      setLoadedSessionId(result.session.id)
      setCreatedHereSessionId(result.session.id)
      setSessionName(result.session.name || '')
      setSessionNotes(result.session.notes || '')
      setSessionLocation(result.session.location_name || '')
      setSessionDate(result.session.date)
      setSessionStartTime(result.session.start_time)
      // The planned (zero-set) exercises exist only locally; the server detail
      // knows only exercises with sets, so it must never re-seed over them.
      userEditedExercisesRef.current = true
      setExercises(plannedExercises)
      setActiveExerciseId(getActiveExerciseId(plannedExercises, null))
      // Prefill last-performance values for the template's exercises, matching
      // the manual-add behaviour (this is the saved-workout prefill bug fix).
      void loadLastPerformanceDefaultsForExercises(
        plannedExercises.map((exercise) => exercise.exercise.id),
      )
      onSessionSave?.(result.session)
      invalidateSessionViews({ withSets: false })
    },
  })

  const startSessionFromTemplate = useCallback(
    async (templateId: string) => {
      beginCommand()
      try {
        await startFromTemplateMutation.mutateAsync(templateId)
        finishCommand()
      } catch (error) {
        console.error('Failed to start workout from template:', error)
        failCommand(error, 'Failed to start workout from template')
      }
    },
    [beginCommand, failCommand, finishCommand, startFromTemplateMutation],
  )

  useEffect(() => {
    if (!initialTemplateId || existingSessionId || session?.id) return
    if (startedTemplateIdRef.current === initialTemplateId) return
    startedTemplateIdRef.current = initialTemplateId
    void startSessionFromTemplate(initialTemplateId)
  }, [existingSessionId, initialTemplateId, session?.id, startSessionFromTemplate])

  const updateSessionMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<WorkoutSessionWriteInput> }) =>
      updateWorkoutSession(id, data),
    onSuccess: (updatedSession) => {
      setSession(updatedSession)
      onSessionSave?.(updatedSession)
      invalidateSessionViews({ withSets: false })
    },
  })

  const isSessionReady = !session || loadedSessionId === session.id

  const saveSession = useCallback(async () => {
    if (!session || !isSessionReady) return

    // Blur fires on every field exit; skip the PATCH when nothing changed.
    if (
      sessionName.trim() === (session.name ?? '').trim() &&
      sessionNotes.trim() === (session.notes ?? '').trim() &&
      sessionLocation.trim() === (session.location_name ?? '').trim() &&
      sessionDate === session.date
    ) {
      return
    }

    if (!sessionDate || Number.isNaN(Date.parse(sessionDate))) {
      setCommandStatus('error')
      setCommandError('Choose a valid workout date before saving.')
      armSaveStatus('error', 3000)
      return
    }

    beginCommand()
    try {
      const locationValue = sessionLocation.trim()
      await updateSessionMutation.mutateAsync({
        id: session.id,
        data: {
          name: sessionName.trim(),
          notes: sessionNotes.trim(),
          date: sessionDate,
          location_name: locationValue === '' ? null : locationValue,
        },
      })
      finishCommand()
      armSaveStatus('saved', 2500)
    } catch (error) {
      console.error('Failed to update session:', error)
      failCommand(error, 'Failed to update workout session')
      armSaveStatus('error', 3000)
    }
  }, [
    armSaveStatus,
    beginCommand,
    failCommand,
    finishCommand,
    isSessionReady,
    session,
    sessionDate,
    sessionLocation,
    sessionName,
    sessionNotes,
    updateSessionMutation,
  ])

  const completeSessionMutation = useMutation({
    mutationFn: (id: string) => completeWorkoutSession(id),
    onSuccess: (completedSession) => {
      setSession(completedSession)
      onSessionComplete?.(completedSession)
      invalidateSessionViews({ withSets: false })
    },
  })

  const completeSession = useCallback(async () => {
    if (!session) return

    beginCommand()
    try {
      await completeSessionMutation.mutateAsync(session.id)
      finishCommand()
    } catch (error) {
      console.error('Failed to complete session:', error)
      failCommand(error, 'Failed to complete workout session')
    }
  }, [beginCommand, completeSessionMutation, failCommand, finishCommand, session])

  const deleteSessionMutation = useMutation({
    mutationFn: (id: string) => deleteWorkoutSession(id),
    onSuccess: () => {
      // A Video Workout has no sets, so exercise recents are unaffected. Drop its
      // cached detail so a reopened id cannot render the deleted card.
      closedWasVideoRef.current = Boolean(detailQuery.data && isVideoWorkout(detailQuery.data))
      invalidateSessionViews({ withSets: !closedWasVideoRef.current })
    },
  })

  const deleteSession = useCallback(async () => {
    if (!session) return false

    beginCommand()
    try {
      await deleteSessionMutation.mutateAsync(session.id)

      if (onSessionDelete) {
        await onSessionDelete(session.id)
        finishCommand()
        return true
      }

      setClosedSessionId(session.id)
      resetSession()
      finishCommand()
      return true
    } catch (error) {
      console.error('Failed to delete session:', error)
      failCommand(error, 'Failed to delete workout')
      return false
    }
  }, [
    beginCommand,
    deleteSessionMutation,
    failCommand,
    finishCommand,
    onSessionDelete,
    resetSession,
    session,
  ])

  // --- Exercise + set editing ---

  const addExercise = useCallback(
    (exercise: ExerciseWithParsedFields) => {
      // Compute the result first, then set state, then run the effect (prefill)
      // — no setState from inside a state updater (issue #0011; StrictMode
      // double-invokes updaters).
      setSelectedExercise(null)

      if (hasExerciseInWorkout(exercises, exercise.id)) {
        setCommandStatus('error')
        setCommandError('This exercise is already in your workout.')
        return
      }

      const { exercises: nextExercises } = addExerciseToWorkout(exercises, exercise)
      userEditedExercisesRef.current = true
      setExercises(nextExercises)
      setCommandStatus('success')
      setCommandError(null)
      setActiveExerciseId(exercise.id)
      void loadLastPerformanceDefaults(exercise.id)
    },
    [exercises, loadLastPerformanceDefaults],
  )

  const removeExerciseSetsMutation = useMutation({
    mutationFn: ({ sessionId, exerciseId }: { sessionId: string; exerciseId: string }) =>
      removeExerciseSets(sessionId, exerciseId),
    onSuccess: () => {
      invalidateSessionViews({ withSets: true })
    },
  })

  const removeExercise = useCallback(
    async (exerciseId: string) => {
      try {
        if (session?.id) {
          beginCommand()
          await removeExerciseSetsMutation.mutateAsync({ sessionId: session.id, exerciseId })
        }

        // Compute the next value first, then set state, then run the effect
        // (reselect active exercise) — no setState from inside a state updater
        // (issue #0011).
        const nextExercises = removeExerciseFromWorkout(exercises, exerciseId)
        userEditedExercisesRef.current = true
        setExercises(nextExercises)
        setActiveExerciseId((currentActiveExerciseId) =>
          getActiveExerciseId(
            nextExercises,
            currentActiveExerciseId === exerciseId ? null : currentActiveExerciseId,
          ),
        )
        finishCommand()
        return true
      } catch (error) {
        console.error('Failed to remove exercise:', error)
        failCommand(error, 'Failed to remove exercise')
        return false
      }
    },
    [beginCommand, exercises, failCommand, finishCommand, removeExerciseSetsMutation, session?.id],
  )

  // "Change exercise": repoint a logged group to a different exercise, keeping
  // its sets. Sets that exist on the server go through the atomic RPC, which
  // only rewrites their exercise_id; the same swap is then applied locally. The
  // session is not reloaded, because the server only knows exercises that have
  // sets and a reload would drop the planned ones (issue #0026). An exercise
  // with no sets has nothing to repoint, so it swaps locally only. Fast-fails on
  // a client-visible duplicate (the server still blocks authoritatively with a
  // 409).
  const changeExerciseMutation = useMutation({
    mutationFn: ({
      sessionId,
      fromExerciseId,
      toExerciseId,
    }: {
      sessionId: string
      fromExerciseId: string
      toExerciseId: string
    }) => changeExerciseSets(sessionId, fromExerciseId, toExerciseId),
    onSuccess: () => {
      invalidateSessionViews({ withSets: true })
    },
  })

  const changeExercise = useCallback(
    async (fromExerciseId: string, toExercise: ExerciseWithParsedFields): Promise<boolean> => {
      if (fromExerciseId === toExercise.id) return false
      if (hasExerciseInWorkout(exercises, toExercise.id)) {
        setCommandStatus('error')
        setCommandError('That exercise is already in your workout.')
        return false
      }

      try {
        beginCommand()
        const hasLoggedSets = exercises.some(
          (item) => item.exercise.id === fromExerciseId && item.sets.length > 0,
        )
        if (session?.id && hasLoggedSets) {
          await changeExerciseMutation.mutateAsync({
            sessionId: session.id,
            fromExerciseId,
            toExerciseId: toExercise.id,
          })
        }
        userEditedExercisesRef.current = true
        setExercises((current) => replaceExerciseInWorkout(current, fromExerciseId, toExercise))
        setActiveExerciseId((currentId) =>
          currentId === fromExerciseId ? toExercise.id : currentId,
        )
        void loadLastPerformanceDefaults(toExercise.id)
        finishCommand()
        return true
      } catch (error) {
        console.error('Failed to change exercise:', error)
        failCommand(error, 'Failed to change exercise')
        return false
      }
    },
    [
      beginCommand,
      changeExerciseMutation,
      exercises,
      failCommand,
      finishCommand,
      loadLastPerformanceDefaults,
      session?.id,
    ],
  )

  const saveSetMutation = useMutation({
    mutationFn: (setData: WorkoutSetInput) => createWorkoutSet(setData),
    onSuccess: () => {
      invalidateSessionViews({ withSets: true })
    },
  })

  const saveSet = useCallback(
    async (exerciseId: string, setData: WorkoutSetInput): Promise<WorkoutSet | null> => {
      if (!session) return null

      try {
        beginCommand()
        const newSet = await saveSetMutation.mutateAsync(setData)
        userEditedExercisesRef.current = true
        setExercises((currentExercises) =>
          appendSetToExercise(currentExercises, exerciseId, newSet),
        )
        finishCommand()
        return newSet
      } catch (error) {
        console.error('Failed to save set:', error)
        failCommand(error, 'Failed to save set')
        return null
      }
    },
    [beginCommand, failCommand, finishCommand, saveSetMutation, session],
  )

  const updateSetMutation = useMutation({
    mutationFn: ({ setId, setData }: { setId: string; setData: WorkoutSetInput }) =>
      updateWorkoutSet(setId, setData),
    onSuccess: () => {
      invalidateSessionViews({ withSets: true })
    },
  })

  const updateSet = useCallback(
    async (
      exerciseId: string,
      setId: string,
      setData: WorkoutSetInput,
    ): Promise<WorkoutSet | null> => {
      try {
        beginCommand()
        const updatedSet = await updateSetMutation.mutateAsync({ setId, setData })
        setExercises((currentExercises) =>
          replaceSetInExercise(currentExercises, exerciseId, setId, updatedSet),
        )
        finishCommand()
        return updatedSet
      } catch (error) {
        console.error('Failed to update set:', error)
        failCommand(error, 'Failed to update set')
        return null
      }
    },
    [beginCommand, failCommand, finishCommand, updateSetMutation],
  )

  const deleteSetMutation = useMutation({
    mutationFn: (setId: string) => deleteWorkoutSet(setId),
    onSuccess: () => {
      invalidateSessionViews({ withSets: true })
    },
  })

  const deleteSet = useCallback(
    async (exerciseId: string, setId: string) => {
      try {
        beginCommand()
        await deleteSetMutation.mutateAsync(setId)
        setExercises((currentExercises) =>
          removeSetFromExercise(currentExercises, exerciseId, setId),
        )
        finishCommand()
        return true
      } catch (error) {
        console.error('Failed to delete set:', error)
        failCommand(error, 'Failed to delete set')
        return false
      }
    },
    [beginCommand, deleteSetMutation, failCommand, finishCommand],
  )

  // Public setters that record an explicit user edit (so startSession knows not
  // to overwrite them with a freshly-computed "now").
  const setSessionDateEdited = useCallback((value: string) => {
    userEditedDateRef.current = true
    setSessionDate(value)
  }, [])
  const setSessionStartTimeEdited = useCallback((value: string) => {
    userEditedStartTimeRef.current = true
    setSessionStartTime(value)
  }, [])

  // `loading` gates the lifecycle buttons (Start/Complete/Delete) — it reflects
  // an in-flight session-lifecycle command, plus the very first bootstrap read
  // when there is no session yet to show (an existing session is prop-seeded, so
  // its buttons stay live while the detail refetches in the background).
  const loading =
    (Boolean(existingSessionId) && !session && detailQuery.isPending) ||
    createSessionMutation.isPending ||
    startFromTemplateMutation.isPending ||
    completeSessionMutation.isPending ||
    deleteSessionMutation.isPending

  // `saveStatus` is the save mutation's live state, with the lingering
  // 'saved'/'error' override taking precedence while its timer runs.
  const saveStatus: SaveStatus =
    saveStatusOverride ?? (updateSessionMutation.isPending ? 'saving' : 'idle')

  const totalSets = useMemo(() => getTotalSets(exercises), [exercises])
  const totalVolume = useMemo(() => getTotalVolume(exercises), [exercises])
  // Tick while the workout is live so the duration stat does not freeze.
  const isSessionLive = Boolean(session) && !session?.end_time
  const [durationNow, setDurationNow] = useState(() => new Date())
  useEffect(() => {
    if (!isSessionLive) return
    setDurationNow(new Date())
    const timer = setInterval(() => setDurationNow(new Date()), 30_000)
    return () => clearInterval(timer)
  }, [isSessionLive])
  const sessionDuration = useMemo(
    () => getSessionDuration(session, durationNow),
    [session, durationNow],
  )
  const resolvedActiveExerciseId = useMemo(
    () =>
      activeExerciseId && exercises.some((exercise) => exercise.exercise.id === activeExerciseId)
        ? activeExerciseId
        : null,
    [activeExerciseId, exercises],
  )
  const activeExercise = useMemo(
    () =>
      resolvedActiveExerciseId
        ? (exercises.find((exercise) => exercise.exercise.id === resolvedActiveExerciseId) ?? null)
        : null,
    [exercises, resolvedActiveExerciseId],
  )

  return {
    session,
    exercises,
    sessionName,
    sessionNotes,
    sessionLocation,
    sessionDate,
    selectedExercise,
    activeExerciseId: resolvedActiveExerciseId,
    activeExercise,
    sessionStartTime,
    isSessionStarted: Boolean(session),
    isSessionReady,
    detailStatus,
    detail: detailSessionId ? detailQuery.data : undefined,
    retryDetail,
    loading,
    isSavingSet: saveSetMutation.isPending || updateSetMutation.isPending,
    saveStatus,
    commandStatus,
    commandError,
    totalSets,
    totalVolume,
    lastPerformanceByExerciseId,
    sessionDuration,
    setSessionName,
    setSessionNotes,
    setSessionLocation,
    setSessionDate: setSessionDateEdited,
    setSessionStartTime: setSessionStartTimeEdited,
    actions: {
      startSession,
      startSessionFromTemplate,
      saveSession,
      completeSession,
      deleteSession,
      addExercise,
      selectActiveExercise: setActiveExerciseId,
      removeExercise,
      changeExercise,
      saveSet,
      updateSet,
      deleteSet,
      getNextSetNumber,
      clearCommandError,
    },
  }
}
