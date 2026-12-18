import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useEffect, useId, useState } from 'react'
import { InlineError } from '@/components/ui/InlineError'
import {
  locationNamesOptions,
  workoutSessionDetailOptions,
} from '@/features/workout-session/client'
import { invalidateWorkoutSessionData } from '@/lib/api/invalidate-workout-session-data'
import { useAuth } from '@/lib/auth'
import type { WorkoutWithDetails } from '@/lib/types/database'
import {
  logVideoWorkout,
  type UpdateVideoWorkoutPatch,
  updateVideoWorkout,
  videoLinksOptions,
} from '../client'
import {
  buildVideoTimes,
  formatDatetimeLocal,
  initialFinishedAt,
  minutesBetween,
  normalizeVideoLink,
  type VideoFormErrors,
  type VideoFormValue,
  validateVideoForm,
} from '../model'
import { VideoNameCombobox } from './VideoNameCombobox'

export type VideoWorkoutFormMode = 'create' | 'edit' | 'duplicate'

export interface VideoWorkoutFormProps {
  open: boolean
  mode: VideoWorkoutFormMode
  /** Required for edit and duplicate. */
  sessionId?: string
  /** 'YYYY-MM-DD' local; create only. Today -> finished-at now; past -> 18:00 that date. */
  defaultDate?: string
  /** 'inline' renders the fields in place (create only): no dialog, no cancel. */
  variant?: 'dialog' | 'inline'
  /** Inline only: Name, Location and Notes carried over from the other kind. */
  initialShared?: SharedFields
  /** Inline only: reports Name, Location and Notes so the parent can carry them back. */
  onSharedChange?: (shared: SharedFields) => void
  /** Inline only: link, minutes and finished-at kept by the parent across a kind switch. */
  initialVideo?: VideoOnlyFields
  onVideoChange?: (video: VideoOnlyFields) => void
  /** Inline only: true while the save request is in flight. */
  onPendingChange?: (pending: boolean) => void
  onClose: () => void
  onSaved: (result: { id: string; date: string; previousDate?: string }) => void
}

export interface SharedFields {
  name: string
  location: string
  notes: string
}

export interface VideoOnlyFields {
  link: string
  minutes: string
  /** Set only once the user edited it; an untouched value is re-defaulted to now. */
  finishedAt?: string
}

interface FieldValues {
  name: string
  link: string
  minutes: string
  finishedAt: string
  location: string
  notes: string
}

// What the form was seeded with: the baseline for dirty tracking. Compared as
// the datetime-local string and integer minutes (not the stored timestamps,
// which carry seconds), so an untouched time field is never sent.
interface Baseline extends FieldValues {
  date?: string
}

const inputClass =
  'min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:placeholder-gray-400'
const labelClass = 'mb-1 block font-medium text-gray-700 text-sm dark:text-gray-300'

function blankValues(
  defaultDate: string | undefined,
  shared?: SharedFields,
  video?: VideoOnlyFields,
): FieldValues {
  return {
    name: shared?.name ?? '',
    link: video?.link ?? '',
    minutes: video?.minutes ?? '',
    finishedAt: video?.finishedAt ?? initialFinishedAt(defaultDate, new Date()),
    location: shared?.location ?? '',
    notes: shared?.notes ?? '',
  }
}

function valuesFromSession(detail: WorkoutWithDetails, mode: 'edit' | 'duplicate'): Baseline {
  const minutes = detail.end_time ? minutesBetween(detail.start_time, detail.end_time) : 0
  const edit = mode === 'edit'
  return {
    name: detail.name ?? '',
    link: detail.video_url ?? '',
    minutes: minutes > 0 ? String(minutes) : '',
    finishedAt:
      edit && detail.end_time
        ? formatDatetimeLocal(new Date(detail.end_time))
        : initialFinishedAt(undefined, new Date()),
    location: detail.location_name ?? '',
    notes: edit ? (detail.notes ?? '') : '',
    date: detail.date,
  }
}

export function VideoWorkoutForm(props: VideoWorkoutFormProps) {
  // Mounted only while open, so every open starts from fresh state and (for
  // edit/duplicate) a fresh seed fetch.
  if (!props.open) return null
  return <VideoWorkoutFormBody {...props} />
}

// Renders the dialog or, with variant 'inline', the same fields in place.
function VideoWorkoutFormBody({
  mode,
  sessionId,
  defaultDate,
  variant = 'dialog',
  initialShared,
  onSharedChange,
  initialVideo,
  onVideoChange,
  onPendingChange,
  onClose,
  onSaved,
}: VideoWorkoutFormProps) {
  const inline = variant === 'inline'
  const { user } = useAuth()
  const userId = user?.id
  const queryClient = useQueryClient()
  const ids = { title: useId(), locations: useId() }
  const seeding = mode !== 'create'

  // Edit/duplicate seed from the editor detail. refetchOnMount 'always' + the
  // isFetchedAfterMount gate guarantee the seed comes from a fetch made after
  // the form mounted: with the app's 30s staleTime a warm cache would otherwise
  // issue no fetch and the form would seed from (or never leave) stale data.
  const detail = useQuery({
    ...workoutSessionDetailOptions(sessionId ?? ''),
    enabled: seeding && Boolean(sessionId),
    refetchOnMount: 'always',
  })
  const suggestionsQuery = useQuery({
    ...videoLinksOptions(userId ?? ''),
    enabled: mode !== 'edit' && Boolean(userId),
  })
  const { data: locationNames = [] } = useQuery(locationNamesOptions())

  const [baseline, setBaseline] = useState<Baseline | null>(
    seeding ? null : blankValues(defaultDate, initialShared, initialVideo),
  )
  const [values, setValues] = useState<FieldValues>(
    () => baseline ?? blankValues(defaultDate, initialShared, initialVideo),
  )
  const [seedError, setSeedError] = useState<string | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: seeds exactly once, when the first post-mount fetch lands.
  useEffect(() => {
    if (!seeding || baseline) return
    if (!detail.isSuccess || !detail.isFetchedAfterMount || !detail.data) return
    if (!detail.data.video_url) {
      setSeedError('This workout is not a Video Workout.')
      return
    }
    const seed = valuesFromSession(detail.data, mode === 'edit' ? 'edit' : 'duplicate')
    setBaseline(seed)
    setValues(seed)
    setSeedError(null)
  }, [seeding, baseline, detail.isSuccess, detail.isFetchedAfterMount, detail.data])

  // biome-ignore lint/correctness/useExhaustiveDependencies: reports only when a shared field changes.
  useEffect(() => {
    if (inline)
      onSharedChange?.({ name: values.name, location: values.location, notes: values.notes })
  }, [inline, values.name, values.location, values.notes])

  const [finishedAtEdited, setFinishedAtEdited] = useState(initialVideo?.finishedAt !== undefined)

  // biome-ignore lint/correctness/useExhaustiveDependencies: reports only when a video-only field changes.
  useEffect(() => {
    if (!inline) return
    onVideoChange?.({
      link: values.link,
      minutes: values.minutes,
      ...(finishedAtEdited ? { finishedAt: values.finishedAt } : {}),
    })
  }, [inline, values.link, values.minutes, values.finishedAt, finishedAtEdited])

  const [fieldErrors, setFieldErrors] = useState<VideoFormErrors>({})

  const save = useMutation({
    mutationFn: async ({
      name,
      link,
      minutes,
      finishedAt,
    }: VideoFormValue): Promise<{ id: string; date: string; previousDate?: string }> => {
      const location = values.location.trim()
      const notes = values.notes.trim()

      if (mode === 'edit' && baseline && sessionId) {
        const patch: UpdateVideoWorkoutPatch = {}
        if (name !== baseline.name.trim()) patch.name = name
        if (link !== normalizeVideoLink(baseline.link)) patch.video_url = link
        if (finishedAt !== baseline.finishedAt || String(minutes) !== baseline.minutes) {
          Object.assign(patch, buildVideoTimes(finishedAt, minutes))
        }
        if (location !== baseline.location.trim()) patch.location_name = location || null
        if (notes !== baseline.notes.trim()) patch.notes = notes
        if (Object.keys(patch).length === 0) return { id: sessionId, date: baseline.date ?? '' }
        const saved = await updateVideoWorkout(sessionId, patch)
        invalidateWorkoutSessionData(queryClient, { setsChanged: false })
        return {
          id: saved.id,
          date: saved.date,
          ...(baseline.date && baseline.date !== saved.date ? { previousDate: baseline.date } : {}),
        }
      }

      const saved = await logVideoWorkout({
        name,
        video_url: link,
        ...buildVideoTimes(finishedAt, minutes),
        ...(location ? { location_name: location } : {}),
        ...(notes ? { notes } : {}),
      })
      invalidateWorkoutSessionData(queryClient, { setsChanged: false })
      return { id: saved.id, date: saved.date }
    },
    onSuccess: (result) => {
      onSaved(result)
      if (!inline) onClose()
    },
  })

  // biome-ignore lint/correctness/useExhaustiveDependencies: reports only when pending flips.
  useEffect(() => {
    if (!inline) return
    onPendingChange?.(save.isPending)
    return () => onPendingChange?.(false)
  }, [inline, save.isPending])

  useEffect(() => {
    if (inline) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !save.isPending) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [inline, onClose, save.isPending])

  const setField = (key: keyof FieldValues) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (save.isPending || !baseline) return
    const result = validateVideoForm(values, new Date())
    setFieldErrors(result.ok ? {} : result.errors)
    if (result.ok) save.mutate(result.value)
  }

  const title =
    mode === 'edit'
      ? 'Edit video workout'
      : mode === 'duplicate'
        ? 'Repeat video workout'
        : 'Log video workout'
  const loadError =
    seeding && !baseline
      ? (seedError ?? (detail.isError ? 'Could not load this workout.' : null))
      : null
  const suggestions = suggestionsQuery.data ?? []

  const form = (
    <form
      noValidate
      onSubmit={submit}
      {...(inline
        ? { 'aria-label': title, className: 'space-y-4' }
        : {
            role: 'dialog',
            'aria-modal': true,
            'aria-labelledby': ids.title,
            className:
              'flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-800 sm:rounded-lg',
          })}
    >
      {!inline && (
        <h2
          id={ids.title}
          className="shrink-0 border-gray-200 border-b px-4 py-3 font-semibold text-gray-900 text-lg dark:border-gray-700 dark:text-white"
        >
          {title}
        </h2>
      )}

      <div
        className={
          inline
            ? 'space-y-4'
            : 'min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4'
        }
      >
        {!baseline ? (
          loadError ? (
            <div className="space-y-3">
              <InlineError message={loadError} />
              {!seedError && (
                <button
                  type="button"
                  onClick={() => void detail.refetch()}
                  className="min-h-11 rounded-lg border border-gray-300 px-4 font-medium text-gray-700 text-sm dark:border-gray-600 dark:text-gray-200"
                >
                  Retry
                </button>
              )}
            </div>
          ) : (
            <div role="status" className="space-y-3" aria-label="Loading workout">
              <div className="h-11 animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700" />
              <div className="h-11 animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700" />
              <div className="h-11 animate-pulse rounded-lg bg-gray-200 dark:bg-gray-700" />
            </div>
          )
        ) : (
          <>
            <div>
              <label htmlFor="video-workout-name" className={labelClass}>
                Name
              </label>
              {mode === 'edit' ? (
                <input
                  id="video-workout-name"
                  type="text"
                  maxLength={100}
                  value={values.name}
                  onChange={(e) => setField('name')(e.target.value)}
                  aria-invalid={fieldErrors.name ? true : undefined}
                  className={inputClass}
                />
              ) : (
                <VideoNameCombobox
                  value={values.name}
                  onChange={setField('name')}
                  suggestions={suggestions}
                  invalid={Boolean(fieldErrors.name)}
                  onPick={(s) =>
                    setValues((current) => ({
                      ...current,
                      name: s.name,
                      link: s.videoUrl,
                      minutes: String(s.durationMinutes),
                      location: s.locationName ?? current.location,
                    }))
                  }
                />
              )}
              <FieldError message={fieldErrors.name} />
              {suggestionsQuery.isError && (
                <p className="mt-1 text-gray-600 text-xs dark:text-gray-400">
                  Couldn't load past videos ·{' '}
                  <button
                    type="button"
                    onClick={() => void suggestionsQuery.refetch()}
                    className="min-h-11 px-1 font-medium text-blue-600 underline dark:text-blue-400"
                  >
                    Retry
                  </button>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="video-workout-link" className={labelClass}>
                Video link
              </label>
              <input
                id="video-workout-link"
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={values.link}
                onChange={(e) => setField('link')(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=…"
                aria-invalid={fieldErrors.link ? true : undefined}
                className={inputClass}
              />
              <FieldError message={fieldErrors.link} />
            </div>

            <div
              className={`grid grid-cols-1 gap-4 ${inline ? 'sm:grid-cols-2' : 'min-[420px]:grid-cols-2'}`}
            >
              <div>
                <label htmlFor="video-workout-minutes" className={labelClass}>
                  Minutes
                </label>
                <input
                  id="video-workout-minutes"
                  type="text"
                  inputMode="numeric"
                  value={values.minutes}
                  onChange={(e) => setField('minutes')(e.target.value)}
                  aria-invalid={fieldErrors.minutes ? true : undefined}
                  className={inputClass}
                />
                <FieldError message={fieldErrors.minutes} />
              </div>
              <div>
                <label htmlFor="video-workout-finished" className={labelClass}>
                  Finished at
                </label>
                <input
                  id="video-workout-finished"
                  type="datetime-local"
                  max={formatDatetimeLocal(new Date())}
                  value={values.finishedAt}
                  onChange={(e) => {
                    setFinishedAtEdited(true)
                    setField('finishedAt')(e.target.value)
                  }}
                  aria-invalid={fieldErrors.finishedAt ? true : undefined}
                  className={inputClass}
                />
                <FieldError message={fieldErrors.finishedAt} />
              </div>
            </div>

            <div>
              <label htmlFor="video-workout-location" className={labelClass}>
                Location (optional)
              </label>
              <input
                id="video-workout-location"
                type="text"
                list={ids.locations}
                maxLength={100}
                value={values.location}
                onChange={(e) => setField('location')(e.target.value)}
                placeholder="e.g., Home Gym"
                className={inputClass}
              />
              <datalist id={ids.locations}>
                {locationNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="video-workout-notes" className={labelClass}>
                Notes (optional)
              </label>
              <textarea
                id="video-workout-notes"
                rows={3}
                value={values.notes}
                onChange={(e) => setField('notes')(e.target.value)}
                className={inputClass}
              />
            </div>

            <InlineError message={save.error instanceof Error ? save.error.message : null} />
          </>
        )}
      </div>

      <div
        className={
          inline
            ? 'flex'
            : 'sticky bottom-0 flex shrink-0 flex-col-reverse gap-3 border-gray-200 border-t bg-white px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)] dark:border-gray-700 dark:bg-gray-800 sm:flex-row sm:justify-end'
        }
      >
        {!inline && (
          <button
            type="button"
            onClick={onClose}
            disabled={save.isPending}
            className="min-h-11 rounded-md border border-gray-300 bg-white px-4 py-2 font-medium text-gray-700 text-sm transition-colors hover:bg-gray-50 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:bg-gray-600"
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          disabled={save.isPending || !baseline}
          className={`min-h-11 rounded-md bg-blue-600 px-4 py-2 font-medium text-sm text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60${inline ? ' w-full sm:w-auto sm:px-6' : ''}`}
        >
          {save.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )

  if (inline) return form
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-4">
      {form}
    </div>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="mt-1 text-red-600 text-sm dark:text-red-400">
      {message}
    </p>
  )
}
