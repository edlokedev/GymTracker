# CI setup findings (2026-11-29)

Found while adding CI and Dependabot (#12) and while cleaning up the first Dependabot run (#47).

1. **Stale `package-lock.json` next to `bun.lock`. Fixed in #47 (file removed).** Dependabot security updates had been editing only this file, so about 10 auto-merged PRs on 2026-11-29 patched nothing that gets installed.
2. **No `typecheck` script.** Open. CI runs `bunx tsc --noEmit` directly. Adding `"typecheck": "tsc --noEmit"` would let CI call `bun run typecheck`, as ashebuddy does.
3. **`better-sqlite3` native build fails on Windows** under Node 25 with no Python (`bun install --frozen-lockfile` in a clean worktree exits 1 at node-gyp). Open. Ubuntu CI is unaffected, but a fresh Windows clone cannot install cleanly.
4. **Biome 2.6.8 upgrade needs code fixes.** Open; Biome bumps now arrive as their own Dependabot PR and CI blocks them until fixed. Markdown is excluded from Biome as of #47. `biome check .` on 2.6.8 reports:
   - `biome.json:11:13`: a deprecated config key (in the `assist` block).
   - `src/routes/__root.test.tsx:38:14`: `lint/correctness/noComponentHookFactories`.
   - `src/lib/supabase/queries/exercise-custom.test.ts:173:21`: `lint/correctness/noUnsafeOptionalChaining`.
   - `src/lib/api/params.test.ts`, `src/router.test.ts`: formatter changes.
5. **TanStack Start 1.131 → 1.170 breaks the build** (Dependabot #41, #44, #46: CI and Vercel preview fail). Open. #41 was closed; do the upgrade deliberately.
6. **README still documents `npm install`** (lines 8, 158, 239). Open; it should say `bun install` / `bun add`.
