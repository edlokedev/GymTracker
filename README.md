# Gymmie

Mobile-first workout tracker: log workouts and video workouts, browse exercises, and see your history and progress.

Vite, TanStack Start, React 19 and Tailwind v4, on Supabase (Postgres, Auth, RLS) and Vercel.

## Run it

```bash
bun install
cp .env.example .env.local   # then fill in the Supabase values
bun run dev                  # http://localhost:3000
```

## Check it

```bash
bun run test
bunx tsc --noEmit
bun run lint
SERVER_PRESET=vercel bun run build
```

## More

- [CLAUDE.md](CLAUDE.md): project rules and source layout
- [CONTEXT.md](CONTEXT.md): domain language
- [docs/adrs/](docs/adrs/): decisions
- [docs/deployment/vercel.md](docs/deployment/vercel.md): deployment
