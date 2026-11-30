import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

// Patterns that must never ship in the production client bundle.
const forbidden: Record<string, RegExp> = {
  'dev JSX runtime': /jsx-dev-runtime|jsxDEV/,
  devtools:
    /TanStackDevtools|TanStackRouterDevtools|ReactQueryDevtools|react-query-devtools|router-devtools|devtools-event-bus|tanstack-devtools/,
  'server-only module':
    /start-server-core|react-start-server|nitropack|srvx|getSupabaseServerClient|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|node:async_hooks/,
}

async function jsFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? jsFiles(join(dir, entry.name))
        : /\.(m?js)$/.test(entry.name)
          ? [join(dir, entry.name)]
          : [],
    ),
  )
  return nested.flat()
}

export interface BundleReport {
  files: number
  findings: string[]
}

// `clientDir` is the built client output (`<out>/public`).
export async function scanClientBundle(clientDir: string): Promise<BundleReport> {
  const files = await jsFiles(clientDir)
  const findings: string[] = []
  for (const file of files) {
    const source = await readFile(file, 'utf8')
    for (const [label, pattern] of Object.entries(forbidden)) {
      const match = pattern.exec(source)
      if (match) findings.push(`${label}: "${match[0]}" in ${file.slice(clientDir.length + 1)}`)
    }
  }
  if (files.length === 0) findings.push(`no client JavaScript found under ${clientDir}`)
  return { files: files.length, findings }
}
