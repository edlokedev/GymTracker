import { safeVideoHref } from '@/features/video-workout/model'

// Small play-glyph marking a Video Workout in lists, chips and calendar cells.
export function VideoMarker({ className = 'h-3.5 w-3.5' }: { className?: string }) {
  return (
    <svg
      data-testid="video-marker"
      viewBox="0 0 24 24"
      className={`${className} shrink-0 text-purple-600 dark:text-purple-300`}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M8 5v14l11-7z" />
    </svg>
  )
}

interface OpenVideoLinkProps {
  videoUrl: string
  className?: string
  onClick?: (event: React.MouseEvent<HTMLAnchorElement>) => void
}

// The link renders as an anchor only when the stored value re-passes the
// protocol check; a legacy or bad value shows as plain text.
export function OpenVideoLink({ videoUrl, className = '', onClick }: OpenVideoLinkProps) {
  const href = safeVideoHref(videoUrl)
  if (!href)
    return <span className="break-all text-gray-600 text-sm dark:text-gray-400">{videoUrl}</span>
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={onClick}
      className={`inline-flex min-h-11 items-center rounded-lg px-3 font-semibold text-blue-700 text-sm underline-offset-2 hover:underline dark:text-blue-300 ${className}`}
    >
      Open video
    </a>
  )
}
