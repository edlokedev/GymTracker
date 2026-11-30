// HTTP parity gate: boots two builds of gymmie (Node preset) against a local
// PostgREST stub and diffs the frozen wire fields of every route.
//
//   tsx scripts/http-parity.ts --baseline <ref|dir> --candidate <ref|dir>
//                              [--candidate-dev <ref|dir>] [--verbose]
//
// A target is a git ref (built here in a temp worktree) or a prebuilt Nitro
// output dir (the `.output` folder, or its parent). `--candidate-dev` is built
// with NODE_ENV=development exported and only gets the bundle check.
// No secrets are read or needed: the server env is a minimal allow-list with
// dummy Supabase keys, and SUPABASE_URL points at the local stub.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scanClientBundle } from './http-parity/bundle'
import { type Diff, diffResponses, normalizeSetCookie, type Snapshot } from './http-parity/compare'
import { knownDeviations, methodsFor, pages, routes, spellingRoutes } from './http-parity/routes'
import { type StubMode, startStub } from './http-parity/stub'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) continue
    const next = argv[i + 1]
    if (next && !next.startsWith('--')) {
      args[arg.slice(2)] = next
      i++
    } else args[arg.slice(2)] = true
  }
  return args
}

// Builds a git ref with the Node preset in a throwaway worktree and keeps only
// the Nitro output.
async function buildRef(ref: string, label: string, workRoot: string, env: NodeJS.ProcessEnv) {
  const tree = join(workRoot, `tree-${label}`)
  const run = (cmd: string, args: string[], cwd: string) =>
    execFileSync(cmd, args, { cwd, stdio: 'inherit', env })
  console.log(`[parity] building ${label} (${ref})`)
  run('git', ['worktree', 'add', '--detach', tree, ref], repoRoot)
  try {
    run('bun', ['install', '--frozen-lockfile', '--ignore-scripts'], tree)
    run('bun', ['run', 'build'], tree)
    const outDir = join(workRoot, `out-${label}`)
    await cp(join(tree, '.output'), outDir, { recursive: true })
    return outDir
  } finally {
    execFileSync('git', ['worktree', 'remove', '--force', tree], { cwd: repoRoot, stdio: 'ignore' })
  }
}

async function resolveTarget(
  arg: string,
  label: string,
  workRoot: string,
  env: NodeJS.ProcessEnv,
): Promise<string> {
  for (const candidate of [arg, join(arg, '.output')]) {
    if (existsSync(join(candidate, 'server', 'index.mjs'))) return resolve(candidate)
  }
  return buildRef(arg, label, workRoot, env)
}

async function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const srv = createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as { port: number }
      srv.close(() => resolvePort(port))
    })
  })
}

interface Running {
  base: string
  stop(): void
}

async function boot(outDir: string, supabaseUrl: string): Promise<Running> {
  const port = await freePort()
  // Allow-list env: nothing from the operator's shell reaches the server.
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    TEMP: process.env.TEMP,
    NODE_ENV: 'production',
    PORT: String(port),
    SUPABASE_URL: supabaseUrl,
    SUPABASE_PUBLISHABLE_KEY: 'parity-dummy-publishable-key',
    SUPABASE_SECRET_KEY: 'parity-dummy-secret-key',
  }
  const child: ChildProcess = spawn(process.execPath, [join(outDir, 'server', 'index.mjs')], {
    env,
    stdio: ['ignore', 'ignore', 'ignore'],
  })
  const base = `http://127.0.0.1:${port}`
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`server from ${outDir} exited early`)
    try {
      await fetch(`${base}/no-such-page`, { redirect: 'manual' })
      return { base, stop: () => child.kill() }
    } catch {
      await new Promise((r) => setTimeout(r, 150))
    }
  }
  child.kill()
  throw new Error(`server from ${outDir} did not start`)
}

// Raw HTTP so odd path spellings (`/./api`, `//api`, `/%61pi`) reach the
// server untouched; fetch would normalise them first.
async function snapshot(base: string, method: string, path: string): Promise<Snapshot> {
  const hasBody = ['POST', 'PUT', 'PATCH'].includes(method)
  const { hostname, port } = new URL(base)
  return new Promise((resolveSnap, reject) => {
    const req = httpRequest(
      {
        hostname,
        port,
        method,
        path,
        headers: hasBody ? { 'content-type': 'application/json' } : {},
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('end', () => {
          const header = (name: string) => {
            const value = res.headers[name]
            return Array.isArray(value) ? value.join(', ') : (value ?? null)
          }
          resolveSnap({
            status: res.statusCode ?? 0,
            body: method === 'HEAD' ? '' : Buffer.concat(chunks).toString('utf8'),
            contentType: header('content-type'),
            cacheControl: header('cache-control'),
            location: header('location'),
            setCookies: (res.headers['set-cookie'] ?? []).map(normalizeSetCookie),
          })
        })
      },
    )
    req.on('error', reject)
    req.end(hasBody ? '{}' : undefined)
  })
}

// First hashed script the home page references, requested as a static asset.
async function mainAssetPath(base: string): Promise<string | null> {
  const html = await (await fetch(`${base}/`)).text()
  return html.match(/(?:src|href)="(\/[^"]*\/[^"/]+-[A-Za-z0-9_-]{8}\.js)"/)?.[1] ?? null
}

function isKnownDeviation(entry: { id: string; mode: StubMode; diff: Diff[] }) {
  return knownDeviations.some(
    (known) =>
      known.id === entry.id &&
      known.mode === entry.mode &&
      entry.diff.length === Object.keys(known.changes).length &&
      entry.diff.every(
        (d) =>
          JSON.stringify(known.changes[d.field]) === JSON.stringify([d.baseline, d.candidate]),
      ),
  )
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (typeof args.baseline !== 'string' || typeof args.candidate !== 'string') {
    console.error('usage: http-parity.ts --baseline <ref|dir> --candidate <ref|dir>')
    process.exit(2)
  }
  const verbose = args.verbose === true
  const workRoot = await mkdtemp(join(tmpdir(), 'gymmie-parity-'))
  // Builds use the plain Node preset: no SERVER_PRESET, and the build decides
  // NODE_ENV itself unless this is the development-bundle build.
  const buildEnv = { ...process.env }
  delete buildEnv.SERVER_PRESET
  delete buildEnv.NODE_ENV
  const devEnv = { ...buildEnv, NODE_ENV: 'development' }
  const stub = await startStub()
  const running: Running[] = []
  const problems: string[] = []
  const diffs: { id: string; mode: StubMode; diff: Diff[] }[] = []
  let failures = 0

  try {
    const baselineDir = await resolveTarget(args.baseline, 'baseline', workRoot, buildEnv)
    const candidateDir = await resolveTarget(args.candidate, 'candidate', workRoot, buildEnv)
    const baseServer = await boot(baselineDir, stub.url)
    running.push(baseServer)
    const candServer = await boot(candidateDir, stub.url)
    running.push(candServer)

    let requests = 0
    const compare = async (mode: StubMode, method: string, path: string) => {
      const [a, b] = await Promise.all([
        snapshot(baseServer.base, method, path),
        snapshot(candServer.base, method, path),
      ])
      requests++
      const diff = diffResponses(a, b)
      if (verbose) console.log(`${mode} ${method} ${path} -> ${a.status}/${b.status}`)
      if (diff.length) diffs.push({ id: `${method} ${path}`, mode, diff })
      return b
    }

    let shapes = 0
    for (const mode of ['success', 'error'] as StubMode[]) {
      stub.setMode(mode)
      for (const route of [...routes, ...spellingRoutes]) {
        for (const method of methodsFor(route)) {
          shapes++
          await compare(mode, method, route.path)
        }
      }
      for (const page of pages) {
        const candidateSnap = await compare(mode, 'GET', page)
        if (page === '/exercises?favourites=false' && mode === 'success') {
          const ok =
            candidateSnap.status === 200 &&
            candidateSnap.contentType?.includes('text/html') &&
            /<body/.test(candidateSnap.body) &&
            candidateSnap.body.length > 1000
          if (!ok) problems.push('SSR: deep link did not return a server-rendered page')
        }
      }
    }

    // Built asset cache headers (names are content-hashed, so paths differ).
    stub.setMode('success')
    const [baseAsset, candAsset] = await Promise.all([
      mainAssetPath(baseServer.base),
      mainAssetPath(candServer.base),
    ])
    if (!baseAsset || !candAsset) problems.push('could not find the main asset in the home page')
    else {
      const [a, b] = await Promise.all([
        snapshot(baseServer.base, 'GET', baseAsset),
        snapshot(candServer.base, 'GET', candAsset),
      ])
      requests++
      console.log(
        `[parity] main asset ${baseAsset} vs ${candAsset}: ${b.status}, cache-control "${b.cacheControl}"`,
      )
      const diff = diffResponses({ ...a, body: '' }, { ...b, body: '' })
      if (diff.length) diffs.push({ id: `GET main asset (${candAsset})`, mode: 'success', diff })
    }

    if (stub.unmatched.length) {
      problems.push(`stub saw unmatched requests: ${[...new Set(stub.unmatched)].join(' | ')}`)
    }

    const bundles: [string, string][] = [['candidate', candidateDir]]
    if (typeof args['candidate-dev'] === 'string') {
      const devDir = await resolveTarget(args['candidate-dev'], 'candidate-dev', workRoot, devEnv)
      bundles.push(['candidate (built with NODE_ENV=development)', devDir])
    }
    bundles.push(['baseline (reference only)', baselineDir])
    for (const [label, dir] of bundles) {
      const report = await scanClientBundle(join(dir, 'public'))
      console.log(
        `[parity] bundle ${label}: ${report.files} js files, ${report.findings.length} findings`,
      )
      for (const finding of report.findings) console.log(`  - ${finding}`)
      if (!label.startsWith('baseline') && report.findings.length) {
        problems.push(`bundle check failed for ${label}`)
      }
    }

    const accepted = diffs.filter((entry) => isKnownDeviation(entry))
    const unexpected = diffs.filter((entry) => !accepted.includes(entry))
    console.log(
      `\n[parity] ${routes.length} routes, ${shapes / 2} method shapes per mode, ${pages.length} pages, 2 stub modes: ${requests} paired requests`,
    )
    for (const { id, mode, diff } of unexpected) {
      console.log(`DIFF [${mode}] ${id}`)
      for (const d of diff) {
        console.log(`  ${d.field}: baseline=${JSON.stringify(d.baseline)?.slice(0, 300)}`)
        console.log(`  ${d.field}: candidate=${JSON.stringify(d.candidate)?.slice(0, 300)}`)
      }
    }
    for (const problem of problems) console.log(`PROBLEM ${problem}`)
    for (const { id, mode } of accepted) {
      const known = knownDeviations.find((k) => k.id === id && k.mode === mode)
      console.log(`KNOWN [${mode}] ${id}: ${known?.reason}`)
    }
    console.log(
      `[parity] diffs: ${unexpected.length}, known deviations: ${accepted.length}, problems: ${problems.length}`,
    )
    failures = unexpected.length + problems.length
  } finally {
    for (const server of running) server.stop()
    await stub.close()
    await rm(workRoot, { recursive: true, force: true })
  }
  process.exit(failures > 0 ? 1 : 0)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
