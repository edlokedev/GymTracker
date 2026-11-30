import { readdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const cacheRoute = {
  src: '/assets/(.*)',
  headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
  continue: true,
}

// Vite emits content-hashed names (`main-BSgxR_Fv.js`); only those may be immutable.
const hashedFile = /-[A-Za-z0-9_-]{8}\.[A-Za-z0-9.]+$/

// Fails the build when the cache route would silently do nothing (the adapter
// moved the assets) or would mark an unhashed file immutable.
// `files` are paths relative to the Vercel static output, e.g. `assets/main-x.js`.
export function assertCacheRouteMatches(files) {
  const route = new RegExp(`^${cacheRoute.src}$`)
  const matched = files.filter((file) => route.test(`/${file}`))
  if (matched.length === 0) {
    throw new Error(`Cache route ${cacheRoute.src} matches no file in the Vercel static output`)
  }
  const unhashed = matched.filter((file) => !hashedFile.test(file))
  if (unhashed.length > 0) {
    throw new Error(`Cache route ${cacheRoute.src} would cache unhashed files: ${unhashed.join(', ')}`)
  }
}

async function listFiles(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? listFiles(`${dir}/${entry.name}`, `${prefix}${entry.name}/`)
        : [`${prefix}${entry.name}`],
    ),
  )
  return nested.flat()
}

// Nitro 3's Vercel preset adds two /assets routes of its own: an immutable one
// ahead of the filesystem phase (it would also stamp a missing asset that falls
// through to the function) and a 404 that answers missing assets with
// `no-store`. Production serves a missing asset as the app's 404 page, so both
// give way to the hit-phase route below.
const isPresetAssetRoute = (route) =>
  !route.handle &&
  ((route.src?.startsWith('^\\/assets') &&
    /immutable/.test(route.headers?.['cache-control'] ?? '')) ||
    (route.src === cacheRoute.src && route.status === 404))

export function patchVercelCache(config) {
  const routes = config.routes.filter((route) => !isPresetAssetRoute(route))
  const hitIndex = routes.findIndex((route) => route.handle === 'hit')
  if (hitIndex === -1) {
    routes.push({ handle: 'hit' }, cacheRoute)
  } else {
    const nextPhase = routes.findIndex((route, index) => index > hitIndex && route.handle)
    const end = nextPhase === -1 ? routes.length : nextPhase
    const alreadyPresent = routes
      .slice(hitIndex + 1, end)
      .some(
        (route) =>
          route.src === cacheRoute.src &&
          route.headers?.['Cache-Control'] === cacheRoute.headers['Cache-Control'] &&
          route.continue === true,
      )
    if (!alreadyPresent) routes.splice(end, 0, cacheRoute)
  }
  return { ...config, routes }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const configPath = '.vercel/output/config.json'
  assertCacheRouteMatches(await listFiles('.vercel/output/static'))
  const config = JSON.parse(await readFile(configPath, 'utf8'))
  await writeFile(configPath, `${JSON.stringify(patchVercelCache(config), null, 2)}\n`)
}
