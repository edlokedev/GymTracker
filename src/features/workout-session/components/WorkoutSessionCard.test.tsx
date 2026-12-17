import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { MouseEventHandler, ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WorkoutSession } from '@/lib/types/database'
import { WorkoutSessionCard } from './WorkoutSessionCard'

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    search: _search,
    ...props
  }: {
    children: ReactNode
    to: string
    search?: unknown
    onClick?: MouseEventHandler<HTMLAnchorElement>
    className?: string
    'aria-label'?: string
    title?: string
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}))

const session: WorkoutSession = {
  id: 'session-1',
  user_id: 'user-1',
  name: 'Push Day',
  date: '2026-05-26',
  start_time: '2026-05-26T10:00:00.000Z',
  end_time: '2026-05-26T10:45:00.000Z',
  created_at: new Date('2026-05-26T10:00:00.000Z'),
  updated_at: new Date('2026-05-26T10:45:00.000Z'),
}

describe('WorkoutSessionCard', () => {
  afterEach(() => {
    cleanup()
  })

  it('uses icon-only accessible actions without triggering the card click', () => {
    const onClick = vi.fn()
    const onDuplicate = vi.fn()
    const onDelete = vi.fn()

    render(
      <WorkoutSessionCard
        session={session}
        isDuplicating={false}
        onDuplicate={onDuplicate}
        onDelete={onDelete}
        onClick={onClick}
      />,
    )

    expect(screen.getByLabelText('Edit Push Day')).toBeInTheDocument()
    expect(screen.getByLabelText('Duplicate Push Day')).toBeInTheDocument()
    expect(screen.getByLabelText('Delete Push Day')).toBeInTheDocument()
    expect(screen.queryByText('Duplicate')).not.toBeInTheDocument()

    fireEvent.click(screen.getByLabelText('Duplicate Push Day'))

    expect(onDuplicate).toHaveBeenCalledWith('session-1')
    expect(onClick).not.toHaveBeenCalled()
  })

  describe('Video Workout', () => {
    const video: WorkoutSession = {
      ...session,
      id: 'video-1',
      name: 'Yoga flow',
      video_url: 'https://example.com/watch?v=1',
      end_time: '2026-05-26T10:30:00.000Z',
    }

    const renderVideo = (props: Partial<React.ComponentProps<typeof WorkoutSessionCard>> = {}) => {
      const handlers = {
        onClick: vi.fn(),
        onDuplicate: vi.fn(),
        onDelete: vi.fn(),
        onEditVideoWorkout: vi.fn(),
        onDuplicateVideoWorkout: vi.fn(),
      }
      render(<WorkoutSessionCard session={video} isDuplicating={false} {...handlers} {...props} />)
      return handlers
    }

    it('shows marker, name, duration and a safe Open video link', () => {
      renderVideo()
      expect(screen.getByText('Yoga flow')).toBeInTheDocument()
      expect(screen.getByTestId('video-marker')).toBeInTheDocument()
      expect(screen.getByText('30 min')).toBeInTheDocument()
      const link = screen.getByRole('link', { name: 'Open video' })
      expect(link).toHaveAttribute('href', 'https://example.com/watch?v=1')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    })

    it('renders an unsafe stored link as plain text without an anchor', () => {
      renderVideo({ session: { ...video, video_url: 'javascript:alert(1)' } })
      expect(screen.queryByRole('link', { name: 'Open video' })).not.toBeInTheDocument()
      expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument()
    })

    it('does not open the detail modal when Open video is clicked', () => {
      const { onClick } = renderVideo()
      fireEvent.click(screen.getByRole('link', { name: 'Open video' }))
      expect(onClick).not.toHaveBeenCalled()
    })

    it('routes Edit and Duplicate to the Video Workout callbacks', () => {
      const h = renderVideo()
      fireEvent.click(screen.getByRole('button', { name: 'Edit Yoga flow' }))
      expect(h.onEditVideoWorkout).toHaveBeenCalledWith('video-1')
      fireEvent.click(screen.getByLabelText('Duplicate Yoga flow'))
      expect(h.onDuplicateVideoWorkout).toHaveBeenCalledWith('video-1')
      expect(h.onDuplicate).not.toHaveBeenCalled()
      expect(h.onClick).not.toHaveBeenCalled()
    })
  })
})
