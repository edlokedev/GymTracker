import type { LogWorkoutKind } from '../log-workout-kind'

interface LogWorkoutKindSwitchProps {
  value: LogWorkoutKind
  onChange: (kind: LogWorkoutKind) => void
  disabled?: boolean
}

const OPTIONS: { kind: LogWorkoutKind; label: string }[] = [
  { kind: 'gym', label: 'Gym' },
  { kind: 'video', label: 'Video' },
]

// Segmented control: blue fill plus bold label marks the selected side, so
// selection never rests on colour alone.
export function LogWorkoutKindSwitch({ value, onChange, disabled }: LogWorkoutKindSwitchProps) {
  return (
    <fieldset className="m-0 grid min-w-0 grid-cols-2 gap-1 rounded-xl border-0 bg-gray-100 p-1 dark:bg-gray-900/60">
      <legend className="sr-only">Workout type</legend>
      {OPTIONS.map(({ kind, label }) => {
        const selected = kind === value
        return (
          <button
            key={kind}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(kind)}
            className={`min-h-11 disabled:cursor-not-allowed disabled:opacity-60 rounded-lg px-4 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              selected
                ? 'bg-blue-600 font-semibold text-white shadow-sm'
                : 'font-medium text-gray-700 hover:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700'
            }`}
          >
            {label}
          </button>
        )
      })}
    </fieldset>
  )
}
