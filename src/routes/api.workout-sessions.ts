import { createFileRoute, notFound as pageNotFound } from '@tanstack/react-router'
import {
  deriveVideoTimes,
  normalizeVideoLink,
  normalizeVideoName,
} from '../features/video-workout/model'
import { type PrivateHandlerContext, privateMethod } from '../lib/api/define-private-route'
import { badRequest, conflict, KIND_SWITCH_MESSAGE, notFound } from '../lib/api/errors'
import { parseIntParam } from '../lib/api/params'
import { workoutSessionQueries } from '../lib/supabase/queries/workout-sessions'
import { workoutTemplateQueries } from '../lib/supabase/queries/workout-templates'
import type { WorkoutSessionInput } from '../lib/types/database'
import { isValidCalendarDate } from '../lib/utils/calendar'

// Reject a `date` field that is present but not a real `YYYY-MM-DD` calendar day.
// Runtime guard — route handlers run unparsed; the zod contract is test-only.
function assertValidDate(date: unknown): void {
  if (
    date !== undefined &&
    date !== null &&
    (typeof date !== 'string' || !isValidCalendarDate(date))
  )
    badRequest('date must be a valid YYYY-MM-DD date')
}

// Video Workout POST: every rule from the spec, mirrored from the DB check so
// the client gets a precise 400. Returns the validated insert input.
function validateVideoWorkoutCreate(
  input: Partial<WorkoutSessionInput>,
): Omit<WorkoutSessionInput, 'user_id'> {
  if ('date' in input) badRequest('date is derived from start_time for a Video Workout')
  const videoUrl = typeof input.video_url === 'string' ? normalizeVideoLink(input.video_url) : null
  if (!videoUrl) badRequest('video_url must be a valid http(s) link')
  const name = normalizeVideoName(input.name)
  if (!name) badRequest('name is required and must be 100 characters or fewer')
  if (input.notes != null && typeof input.notes !== 'string') badRequest('notes must be a string')
  const times = deriveVideoTimes(input.start_time, input.end_time, Date.now())
  if (!times.ok) badRequest(times.error)
  return {
    ...input,
    video_url: videoUrl as string,
    name: name as string,
    date: times.ok ? times.date : undefined,
  }
}

// Video Workout PATCH: validate the resulting row. Metadata-only patches keep
// the stored date; the date only moves through start_time + end_time.
function validateVideoWorkoutPatch(updates: Partial<WorkoutSessionInput>): void {
  if ('date' in updates) badRequest('date is derived from start_time for a Video Workout')
  if (updates.name !== undefined) {
    const name = normalizeVideoName(updates.name)
    if (!name) badRequest('name is required and must be 100 characters or fewer')
    updates.name = name as string
  }
  if ('start_time' in updates || 'end_time' in updates) {
    const times = deriveVideoTimes(updates.start_time, updates.end_time, Date.now())
    if (!times.ok) badRequest(times.error)
    updates.date = times.ok ? times.date : undefined
  }
}

// A video_url key in a PATCH may only change one link to another valid link;
// anything that would flip the session kind is a 409, bad input a 400.
function normalizePatchVideoLink(link: unknown, isVideoWorkout: boolean): string | undefined {
  if (link === undefined) return undefined
  if (link === null || link === '') {
    if (isVideoWorkout) conflict(KIND_SWITCH_MESSAGE)
    badRequest('video_url must be a valid http(s) link')
  }
  const normalized = typeof link === 'string' ? normalizeVideoLink(link) : null
  if (!normalized) badRequest('video_url must be a valid http(s) link')
  if (!isVideoWorkout) conflict(KIND_SWITCH_MESSAGE)
  return normalized as string
}

// Private workout-session CRUD. Identity is derived from the Supabase session
// on the request — `userId` is NEVER read from query string or body. RLS
// enforces ownership at the database layer.
//
// With ?id=… GET returns a single session. With ?id=…&includeDetails=true the
// response is a WorkoutWithDetails (sets grouped by exercise). Without id it
// returns a paginated list.

export const getWorkoutSessions = async ({ supabase, url }: PrivateHandlerContext) => {
  const sessionId = url.searchParams.get('id')
  const includeDetails = url.searchParams.get('includeDetails') === 'true'

  if (sessionId) {
    const data = includeDetails
      ? await workoutSessionQueries.getWithDetails(supabase, sessionId)
      : await workoutSessionQueries.getById(supabase, sessionId)
    if (!data) notFound('Session not found')
    return data
  }

  const limit = parseIntParam(url.searchParams.get('limit'), {
    name: 'limit',
    defaultValue: 20,
    min: 1,
    max: 100,
  })
  const offset = parseIntParam(url.searchParams.get('offset'), {
    name: 'offset',
    defaultValue: 0,
    min: 0,
    max: 100000,
  })
  const locationName = url.searchParams.get('location_name') ?? undefined
  return workoutSessionQueries.list(supabase, limit, offset, locationName)
}

export const createWorkoutSession = async ({ user, supabase, request }: PrivateHandlerContext) => {
  const url = new URL(request.url)
  const action = url.searchParams.get('action')

  if (action === 'duplicate') {
    const duplicateId = url.searchParams.get('duplicateId')?.trim()
    if (!duplicateId) badRequest('duplicateId is required')

    // Body is optional ({ date }); tolerate an empty/absent body.
    const body = (await request.json().catch(() => ({}))) as { date?: string }
    assertValidDate(body.date)

    const session = await workoutSessionQueries.duplicate(
      supabase,
      user.id,
      duplicateId as string,
      body.date,
    )
    if (!session) notFound('Session not found')
    return session
  }
  if (action === 'startFromTemplate') {
    const body = (await request.json()) as { templateId?: string; date?: string }
    const templateId = body.templateId?.trim()
    if (!templateId) badRequest('templateId is required')
    assertValidDate(body.date)

    const result = await workoutTemplateQueries.startFromTemplate(
      supabase,
      user.id,
      templateId,
      body.date,
    )
    if (!result) notFound('Template not found')
    return result
  }
  if (action) badRequest('Unsupported workout session action')

  // Accept the session input shape but ignore any user_id the client sent.
  // Identity is always taken from the Supabase JWT.
  const rawBody = (await request.json()) as Partial<WorkoutSessionInput>
  const { user_id: _ignored, ...input } = rawBody
  void _ignored
  assertValidDate(input.date)
  if (input.location_name !== undefined && input.location_name !== null) {
    if (typeof input.location_name !== 'string') badRequest('location_name must be a string')
    const trimmed = input.location_name.trim()
    if (trimmed.length > 100) badRequest('location_name must be 100 characters or fewer')
    input.location_name = trimmed === '' ? undefined : trimmed
  }
  if (input.video_url !== undefined) {
    return workoutSessionQueries.create(supabase, user.id, validateVideoWorkoutCreate(input))
  }
  return workoutSessionQueries.create(supabase, user.id, input)
}

export const patchWorkoutSession = async ({ supabase, request, url }: PrivateHandlerContext) => {
  const sessionId = url.searchParams.get('id')
  const action = url.searchParams.get('action')
  if (!sessionId) badRequest('Session ID is required')

  if (action === 'complete') {
    const session = await workoutSessionQueries.complete(supabase, sessionId as string)
    if (!session) notFound('Session not found or already completed')
    return session
  }

  const rawBody = (await request.json()) as Partial<WorkoutSessionInput>
  const { user_id: _ignored, ...updates } = rawBody
  void _ignored
  assertValidDate(updates.date)

  if (updates.location_name !== undefined && updates.location_name !== null) {
    if (typeof updates.location_name !== 'string') badRequest('location_name must be a string')
    const trimmed = updates.location_name.trim()
    if (trimmed.length > 100) badRequest('location_name must be 100 characters or fewer')
    updates.location_name = trimmed === '' ? null : trimmed
  }

  // Validate the resulting row: the current kind decides which rules apply.
  const current = await workoutSessionQueries.getById(supabase, sessionId as string)
  if (!current) notFound('Session not found')
  const isVideoWorkout = Boolean(current?.video_url)
  const link = normalizePatchVideoLink(updates.video_url, isVideoWorkout)
  if (isVideoWorkout) validateVideoWorkoutPatch(updates)
  if (link !== undefined) updates.video_url = link

  const session = await workoutSessionQueries.update(supabase, sessionId as string, updates)
  if (!session) notFound('Session not found')
  return session
}

export const deleteWorkoutSession = async ({ supabase, url }: PrivateHandlerContext) => {
  const sessionId = url.searchParams.get('id')
  if (!sessionId) badRequest('Session ID is required')

  const ok = await workoutSessionQueries.delete(supabase, sessionId as string)
  if (!ok) notFound('Session not found')
  return {}
}

export const Route = createFileRoute('/api/workout-sessions')({
  // Page requests that reach this route (a method with no handler) 404, as before.
  beforeLoad: () => {
    throw pageNotFound()
  },
  server: {
    handlers: {
      GET: privateMethod(getWorkoutSessions),
      POST: privateMethod(createWorkoutSession),
      PATCH: privateMethod(patchWorkoutSession),
      DELETE: privateMethod(deleteWorkoutSession),
    },
  },
})
