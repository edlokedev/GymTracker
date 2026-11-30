import { createFileRoute, notFound as pageNotFound } from '@tanstack/react-router'
import dayjs from 'dayjs'
import { type PrivateHandlerContext, privateMethod } from '../lib/api/define-private-route'
import { badRequest } from '../lib/api/errors'
import { parseIntParam } from '../lib/api/params'
import { getProgressData } from '../lib/supabase/queries/progress'
import type { ProgressMetric } from '../lib/types/progress'

const PROGRESS_METRICS: ProgressMetric[] = [
  'weight',
  'reps',
  'volume',
  'duration',
  'distance',
  'speed',
]

function parseMetric(value: string | null): ProgressMetric {
  if (!value) return 'volume'
  if (PROGRESS_METRICS.includes(value as ProgressMetric)) return value as ProgressMetric
  badRequest('Invalid progress metric')
}

export const getProgress = async ({ user, supabase, url }: PrivateHandlerContext) => {
  const searchParams = url.searchParams
  const exerciseIds = searchParams.get('exercises')?.split(',').filter(Boolean) || []
  const startDate =
    searchParams.get('startDate') || dayjs().subtract(90, 'day').format('YYYY-MM-DD')
  const endDate = searchParams.get('endDate') || dayjs().format('YYYY-MM-DD')
  const metric = parseMetric(searchParams.get('metric'))
  const limit = parseIntParam(searchParams.get('limit'), {
    name: 'limit',
    defaultValue: 1000,
    min: 1,
    max: 1000,
  })

  if (dayjs(startDate).isAfter(dayjs(endDate))) {
    badRequest('Start date cannot be after end date')
  }

  const progressData = await getProgressData(supabase, {
    userId: user.id,
    exerciseIds: exerciseIds.length > 0 ? exerciseIds : undefined,
    startDate,
    endDate,
    metric,
    limit,
  })

  return {
    progress: progressData,
    totalExercises: progressData.length,
    dateRange: { start: startDate, end: endDate },
  }
}

export const Route = createFileRoute('/api/progress')({
  // Page requests that reach this route (a method with no handler) 404, as before.
  beforeLoad: () => {
    throw pageNotFound()
  },
  server: {
    handlers: {
      GET: privateMethod(getProgress),
    },
  },
})
