// Pure comparison helpers for scripts/http-parity.ts.

export interface Snapshot {
  status: number
  body: string
  contentType: string | null
  cacheControl: string | null
  location: string | null
  // Normalised, in response order (the count is part of the contract).
  setCookies: string[]
}

export interface Diff {
  field: string
  baseline: unknown
  candidate: unknown
}

// `name=value` kept as is; attributes lowercased and sorted so attribute
// order never counts as a difference, but presence and value always do.
export function normalizeSetCookie(header: string): string {
  const [pair, ...attrs] = header.split(';').map((part) => part.trim())
  const sorted = attrs
    .filter(Boolean)
    .map((attr) => {
      const eq = attr.indexOf('=')
      return eq === -1
        ? attr.toLowerCase()
        : `${attr.slice(0, eq).toLowerCase()}=${attr.slice(eq + 1)}`
    })
    .sort()
  return [pair, ...sorted].join('; ')
}

// Structural form of an SSR page: the document markup and text. Script
// elements, <link> tags and comments are dropped because their count, order
// and content come from the framework version (stream parts, dehydrated
// state, suspense markers, preload order) and carry Vite content hashes.
// Where assets are served from is compared separately via assetBases().
export function normalizeHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '')
    .replace(/<link\b[^>]*>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
}

// Directories the page loads hashed JS/CSS from, e.g. ["/assets"]. A moved
// asset prefix (say /assets -> /_build) shows up here.
export function assetBases(html: string): string[] {
  const bases = new Set<string>()
  const asset = /(?:src|href)="(\/[^"]*)\/[^"/]+-[A-Za-z0-9_-]{8}\.(?:js|css)"/g
  for (const match of html.matchAll(asset)) {
    bases.add(match[1])
  }
  return [...bases].sort()
}

function normalizeBody(snapshot: Snapshot): string {
  return snapshot.contentType?.includes('text/html') ? normalizeHtml(snapshot.body) : snapshot.body
}

export function diffResponses(baseline: Snapshot, candidate: Snapshot): Diff[] {
  const checks: [string, unknown, unknown][] = [
    ['status', baseline.status, candidate.status],
    ['body', normalizeBody(baseline), normalizeBody(candidate)],
    ['asset-bases', assetBases(baseline.body), assetBases(candidate.body)],
    ['content-type', baseline.contentType, candidate.contentType],
    ['cache-control', baseline.cacheControl, candidate.cacheControl],
    ['location', baseline.location, candidate.location],
    ['set-cookie', baseline.setCookies, candidate.setCookies],
  ]
  return checks
    .filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b))
    .map(([field, a, b]) => ({ field, baseline: a, candidate: b }))
}
