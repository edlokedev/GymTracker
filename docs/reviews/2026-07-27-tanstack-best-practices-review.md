# TanStack Best-Practices Review — 2026-07-27

Scope: audit vs TanStack Start/Router/Query conventions + lens from TanStack's "We Stopped Using RSC" article (bundle discipline, boring data flow). Read-only; no code changed. Reviewer: Claude (agent audit of full router/routes/features/lib surface + bun.lock).

## Verdict

Strong. Core wiring is textbook: per-request QueryClient in router context, `setupRouterSsrQueryIntegration`, single-source query-key factories, server-side auth boundary, uniform envelope. Deviations are mostly known + documented in ADR-0007. Two real violations of own architecture (progress feature, `ownedCustomIds`).

## Checklist

| # | Item | Verdict |
|---|---|---|
| 1 | File-based routing + code splitting | COMPLIANT (Start forces autoCodeSplitting) |
| 2 | Data loading in loaders | PARTIAL — only `/exercises` (deliberate, ADR-0007 pre-P13); progress feature bypasses Query entirely |
| 3 | queryClient in context + SSR query integration | COMPLIANT (`src/router.tsx:57-86`) |
| 4 | validateSearch + typed nav | PARTIAL — hand-rolled coercers not zod; `parseSearch` JSON.parses every param (foot-gun) |
| 5 | defaultPreload + error/notFound | PARTIAL — preload+errorComponent yes; **no notFoundComponent anywhere** |
| 6 | beforeLoad auth guards | PARTIAL — none; client-side gating per component (pre-P13 deliberate) |
| 7 | queryOptions factories, single-source keys | COMPLIANT — exemplary (`src/lib/api/query-keys.ts`) |
| 8 | useSuspenseQuery + staleTime | PARTIAL — zero useSuspenseQuery; staleTime correct (30s default, Infinity facets) |
| 9 | Mutation invalidation | COMPLIANT — incl. canonical optimistic favourites |
| 10 | No server-state in useState/useEffect | PARTIAL — 3 violations (below) |
| 11 | Server-only code confinement | COMPLIANT — service key server-only, verified |
| 12 | Server fn validators + server auth | PARTIAL — auth exemplary (`privateMethod`, user_id stripping); runtime body validation test-only for most routes |
| 13 | Shared response envelope | COMPLIANT |
| 14 | Client dep weight | COMPLIANT (dayjs fine; minor dep placement nits) |
| 15 | Boring data flow | COMPLIANT — route→hook→factory→fetch→server route→Supabase, one envelope |
| 16 | Version alignment | COMPLIANT — bun.lock resolves ALL @tanstack/* to single 1.131.50; feared mismatch illusory |

## Top issues

1. **HIGH — Progress feature bypasses Query.** `src/features/progress/useProgressDashboard.ts:32-56` manual useEffect+useState fetch loop — exact pattern ADR-0007 eliminates. No cache/dedupe/race protection. Fix: `progressDataOptions(params)` factory on existing `queryKeys.progress.data(params)`, swap effect for `useQuery`.
2. **HIGH — `ownedCustomIds` repeats incident pattern.** `src/features/exercise-library/components/ExerciseBrowser.tsx:37-59` useEffect fetch into useState — same shape as ~280k-invocations/day incident (`src/lib/auth/index.ts:56-61`); safe only via memo discipline. Fix: `useQuery({ enabled: Boolean(userId) })` + factory key + invalidate from custom-exercise mutations.
3. **MED — No notFoundComponent.** Add `defaultNotFoundComponent` in `createRouter`.
4. **MED — Runtime input validation inconsistent.** zod contracts exist (`src/lib/api/contracts/`) but enforced only in tests for most routes; handlers cast (`api.workout-sessions.ts:86,109`). Parse in handler per `api.exercises.custom.ts:9-16` pattern, or teach `privateMethod` an optional schema.
5. **MED — No beforeLoad auth.** When P13 lands: session into router context, `beforeLoad` + `redirect()` on private routes, drop per-component LoginPage branches.
6. **LOW/MED — workout-history hand-rolled pagination** (`useWorkoutHistory.ts:37-40` appendedPages) → `useInfiniteQuery`; unify two divergent location-edit mechanisms (history setQueryData vs calendar `locationOverride` state).
7. **LOW — Dual lockfiles.** `package-lock.json` (376KB) alongside `bun.lock` → split-brain risk. Delete npm lockfile; bump stale package.json ranges (router-plugin ^1.121.2 → 1.131.x).
8. **LOW — Config hygiene.** Unused `rrule` in `ssr.noExternal` (vite.config.ts:57); `@types/node`/`vite-tsconfig-paths`/`@tailwindcss/vite` in dependencies not devDependencies; consider zod validateSearch + retiring JSON.parse `parseSearch`.
9. **LOW — useSuspenseQuery for loader-backed `/exercises`** to type-enforce loader→component contract.

## Done well

- Query-key discipline: one factory module, zero inline keys.
- Router↔Query SSR integration exactly per docs; `defaultPreloadStaleTime: 0`.
- Server-side auth boundary provable end to end; `.env` ignored; service key confined.
- `/exercises` loader model implementation (shared factories, loaderDeps).
- ADR-0007 honest migration record — most deviations already known/scoped there.

## Article lens (RSC post)

No ecosystem-checkbox chasing: no RSC, lean deps, traceable data flow. Matches article's "boring path" conclusion.
