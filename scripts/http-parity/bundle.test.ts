import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { scanClientBundle } from './bundle'

let dir: string
afterEach(() => rm(dir, { recursive: true, force: true }))

async function bundle(files: Record<string, string>) {
  dir = await mkdtemp(join(tmpdir(), 'bundle-scan-'))
  await mkdir(join(dir, 'assets'))
  for (const [name, source] of Object.entries(files)) {
    await writeFile(join(dir, 'assets', name), source)
  }
  return scanClientBundle(dir)
}

describe('scanClientBundle', () => {
  it('passes a clean production bundle', async () => {
    const report = await bundle({ 'main-aaaaaaaa.js': 'export const a = jsx("div", {})' })
    expect(report).toEqual({ files: 1, findings: [] })
  })

  it('flags the dev JSX runtime, devtools and server-only modules', async () => {
    const report = await bundle({
      'a-aaaaaaaa.js': 'jsxDEV("div", {}, void 0, false, { fileName: "x.tsx" })',
      'b-bbbbbbbb.js': 'import "@tanstack/react-query-devtools"',
      'c-cccccccc.js': 'const s = "SUPABASE_SECRET_KEY"',
    })
    expect(report.findings).toHaveLength(3)
  })

  it('fails when there is no client JavaScript to scan', async () => {
    expect((await bundle({})).findings[0]).toMatch(/no client JavaScript/)
  })
})
