import { useState } from 'react'
import { VideoWorkoutForm, type VideoWorkoutFormProps } from './VideoWorkoutForm'

interface LogVideoWorkoutEntryProps {
  className?: string
  onSaved?: VideoWorkoutFormProps['onSaved']
}

// The "Log video workout" control plus its create-mode dialog, shared by the
// home overview and the /workout new-session state.
export function LogVideoWorkoutEntry({ className = '', onSaved }: LogVideoWorkoutEntryProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`motion-press flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border border-purple-300 bg-purple-50 px-4 py-2 font-semibold text-purple-700 text-sm shadow-sm transition-colors hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/20 dark:text-purple-300 dark:hover:bg-purple-950/35 ${className}`}
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
        Log video workout
      </button>
      <VideoWorkoutForm
        open={open}
        mode="create"
        onClose={() => setOpen(false)}
        onSaved={(result) => onSaved?.(result)}
      />
    </>
  )
}
