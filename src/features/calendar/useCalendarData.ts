import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CalendarState, WorkoutSessionWithSets } from '@/lib/types/calendar'
import { getRolling30DayRange } from '@/lib/utils/calendar'
import { calendarDataOptions, workoutDayOptions } from './client'
import { emptyCalendarSummary, toWorkoutEvents } from './model'

/**
 * Calendar server state via TanStack Query (ADR-0007, Phase 1).
 *
 * Local state owns only navigation/UI: the anchor `currentDate` (which derives
 * the rolling window), the selected date, modal open/closed, view mode, and an
 * optional location override applied after an inline edit. All server reads are
 * `useQuery`:
 *   - calendar window  → `calendarDataOptions(currentDate)`
 *   - day drill-down   → `workoutDayOptions(selectedDate)` (enabled with modal)
 *
 * This replaces the old imperative `loadCalendarData`/`loadWorkoutDetails`, the
 * fetch-inside-setState bug in `navigateMonth` (issue #0003 calendar site), and
 * the hand-rolled stale-response race — Query's last-request-wins guarantees the
 * rendered window matches the most recent navigation.
 */
export const useCalendarData = (userId: string) => {
  const enabled = Boolean(userId)

  const [currentDate, setCurrentDate] = useState<Date>(() => new Date())
  const [selectedDate, setSelectedDate] = useState<Date | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [calendarView, setCalendarView] = useState<CalendarState['calendarView']>('rolling')
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  // Optimistic locations by session id; cleared whenever the day data updates.
  const [locationOverrides, setLocationOverrides] = useState<Record<string, string | null>>({})

  const dateRange = useMemo(() => getRolling30DayRange(currentDate), [currentDate])

  const calendarQuery = useQuery({ ...calendarDataOptions(currentDate), enabled })

  const dayQuery = useQuery({
    ...workoutDayOptions(selectedDate ?? new Date(0)),
    enabled: enabled && isModalOpen && selectedDate !== null,
  })

  const workoutData = calendarQuery.data?.workouts ?? []
  const summaryStats = calendarQuery.data?.summary ?? emptyCalendarSummary

  // Fresh day data supersedes any optimistic location: a later change made
  // elsewhere (e.g. VideoWorkoutForm) must not be masked by a stale override.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the data update is the trigger
  useEffect(() => {
    setLocationOverrides((current) => (Object.keys(current).length ? {} : current))
  }, [dayQuery.data])

  const daySessions = useMemo(() => dayQuery.data ?? [], [dayQuery.data])

  // The selected session (falling back to the first when none/unknown), with an
  // optimistic location override applied after an inline edit.
  const selectedWorkout = useMemo<WorkoutSessionWithSets | null>(() => {
    const chosen = daySessions.find((s) => s.id === selectedSessionId) ?? daySessions[0] ?? null
    if (!chosen) return null
    if (chosen.id in locationOverrides) {
      return { ...chosen, locationName: locationOverrides[chosen.id] ?? undefined }
    }
    return chosen
  }, [daySessions, selectedSessionId, locationOverrides])

  const error = calendarQuery.error
    ? calendarQuery.error instanceof Error
      ? calendarQuery.error.message
      : 'Failed to load calendar data'
    : null

  const isLoading =
    (calendarQuery.isPending && enabled) || (isModalOpen && dayQuery.isPending && enabled)

  const state: CalendarState = {
    currentDate,
    selectedDate,
    dateRange,
    workoutData,
    selectedWorkout,
    daySessions,
    selectedSessionId: selectedWorkout?.id ?? null,
    isLoading,
    error,
    isModalOpen,
    calendarView,
    summaryStats,
  }

  const actions = {
    setCurrentDate: useCallback((date: Date) => {
      setCurrentDate(date)
    }, []),

    selectDate: useCallback((date: Date | null) => {
      setSelectedDate(date)
    }, []),

    navigateMonth: useCallback((direction: 'prev' | 'next') => {
      // Compute the next anchor and set it — no fetch inside the updater. The
      // derived query key changes, so Query fetches the new window (issue #0003
      // calendar-site fix).
      setCurrentDate((prev) => {
        // dayjs clamps to month end (Mar 31 -1mo = Feb 28) where setMonth overflows.
        return dayjs(prev)
          .add(direction === 'next' ? 1 : -1, 'month')
          .toDate()
      })
    }, []),

    openWorkoutModal: useCallback((date: Date) => {
      setLocationOverrides({})
      setSelectedSessionId(null)
      setSelectedDate(date)
      setIsModalOpen(true)
    }, []),

    closeWorkoutModal: useCallback(() => {
      setIsModalOpen(false)
      setSelectedDate(null)
      setSelectedSessionId(null)
      setLocationOverrides({})
    }, []),

    selectSession: useCallback((sessionId: string) => {
      setSelectedSessionId(sessionId)
    }, []),

    refreshData: useCallback(() => {
      void calendarQuery.refetch()
    }, [calendarQuery]),

    setCalendarView: useCallback((view: CalendarState['calendarView']) => {
      setCalendarView(view)
    }, []),

    updateSessionLocation: useCallback((sessionId: string, locationName: string | null) => {
      setLocationOverrides((current) => ({ ...current, [sessionId]: locationName }))
    }, []),
  }

  const workoutEvents = useMemo(() => toWorkoutEvents(workoutData), [workoutData])

  return {
    state,
    actions,
    workoutEvents,
    refetchCalendar: calendarQuery.refetch,
  }
}
