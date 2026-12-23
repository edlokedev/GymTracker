import { useId, useState } from 'react'
import type { VideoLinkSuggestion } from '../client'

const MAX_SUGGESTIONS = 8

interface VideoNameComboboxProps {
  value: string
  onChange: (value: string) => void
  onPick: (suggestion: VideoLinkSuggestion) => void
  suggestions: VideoLinkSuggestion[]
  invalid?: boolean
  describedBy?: string
}

// Name input with past-video suggestions. The list renders in the normal flow
// (not as an absolutely positioned popover) so the sheet's scroll container can
// never clip it, and it stays reachable above the on-screen keyboard.
export function VideoNameCombobox({
  value,
  onChange,
  onPick,
  suggestions,
  invalid,
  describedBy,
}: VideoNameComboboxProps) {
  const listId = useId()
  const [open, setOpen] = useState(false)
  const query = value.trim().toLowerCase()
  const visible = suggestions
    .filter((s) => query === '' || s.name.toLowerCase().includes(query))
    .slice(0, MAX_SUGGESTIONS)
  const expanded = open && visible.length > 0

  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <input
        id="video-workout-name"
        type="text"
        role="combobox"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        maxLength={100}
        value={value}
        placeholder="e.g., Jordan Yeoh 20 min HIIT"
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          onChange(event.target.value)
          setOpen(true)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && expanded) {
            event.preventDefault()
            setOpen(false)
          }
        }}
        className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 placeholder-gray-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white dark:placeholder-gray-400"
      />
      {expanded && (
        <div
          id={listId}
          role="listbox"
          aria-label="Past videos"
          className="mt-1 max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 bg-white dark:divide-gray-700 dark:border-gray-600 dark:bg-gray-800"
        >
          {visible.map((suggestion) => (
            <button
              key={suggestion.videoUrl}
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => {
                onPick(suggestion)
                setOpen(false)
              }}
              className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-gray-900 text-sm hover:bg-gray-50 dark:text-white dark:hover:bg-gray-700"
            >
              <span className="min-w-0 truncate">{suggestion.name}</span>
              <span className="shrink-0 text-gray-500 text-xs dark:text-gray-400">
                {suggestion.durationMinutes} min
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
