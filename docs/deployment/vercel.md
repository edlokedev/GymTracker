# Deploying Gymmie to Vercel with Supabase

This guide walks through provisioning Supabase, applying schema and seed data,
configuring Google OAuth, and deploying the app to Vercel. It assumes you have
the Supabase CLI (`supabase --version`), Bun, Node 24, and a Vercel account.

## 1. Provision a Supabase project

1. Sign in to <https://supabase.com> and create a new project.
2. Pick a strong database password and the closest region.
3. From **Settings → API Keys**, note these values — you will paste them into
   Vercel later. Supabase moved to a new key naming convention in 2026; the
   legacy `anon` / `service_role` JWTs still appear under a "Legacy" tab but
   prefer the new keys for new projects:
   - `Project URL`              → `SUPABASE_URL` and `VITE_SUPABASE_URL`
   - `Publishable key` (`sb_publishable_…`)
                                → `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `Secret key` (`sb_secret_…`)
                                → `SUPABASE_SECRET_KEY` (server-only)

   (The legacy env-var names `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY`
   are still read as fallbacks by `src/lib/env.ts` if your project hasn't
   rotated yet.)

## 2. Apply database migrations

For a new, empty project, from the repo root:

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

`db push` applies every file under `supabase/migrations/` to the linked remote
project.

**Existing production database:** apply a new migration before deploying the
code that needs it, and keep the version numbers the same on both sides:

- With the CLI, run `supabase db push --dry-run` first. It must list only the
  new file. If it lists anything else or reports a mismatch, stop and compare
  with `supabase migration list`; don't add `--include-all`.
- The dashboard and the Supabase MCP tool record a migration under the time it
  was applied, not under the file's number. Rename the file to the recorded
  version afterwards.

## 3. Seed the exercise catalog

The catalog seeder uses the secret key, so it must be run from a trusted
machine (your laptop or CI), never from the browser.

```bash
# PowerShell
$env:SUPABASE_URL = "https://<ref>.supabase.co"
$env:SUPABASE_SECRET_KEY = "sb_secret_..."
bun run supabase:seed-exercises

# bash/zsh
export SUPABASE_URL="https://<ref>.supabase.co"
export SUPABASE_SECRET_KEY="sb_secret_..."
bun run supabase:seed-exercises
```

The seeder is idempotent — running it twice should not duplicate rows.

## 4. Configure Google OAuth on Supabase

Follow [../oauth-setup.md](../oauth-setup.md).

## 5. Configure the Vercel project

1. Import the GitHub repo into Vercel. Vercel will detect a Vite project — that
   is fine, the bundled `vercel.json` overrides framework detection so the
   TanStack Start Nitro build wins.
2. Open **Settings → Environment Variables** and add these from `.env.example`,
   for the environments you want them in (Production, Preview, Development):
   - `SUPABASE_URL` and `VITE_SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_SITE_URL`: the public address (`https://...`), for Production only.
     On Preview, leave it unset so sign-in returns to the preview.

   The `VITE_` values are built into the browser code. Never give the secret
   key a `VITE_` name; only the catalog seeder needs it, so it does not have to
   be on Vercel.

`vercel.json` already sets the build command, including `SERVER_PRESET=vercel`.

## 6. Deploy

A push to `main` or a pull request builds a **preview**. Production changes only
when a build is promoted:

1. Apply any new migration first (section 2).
2. Check the preview of `main`.
3. Promote it in the Vercel dashboard.
4. Open the live address and check that sign-in lands on `/` and that workouts
   load. To go back, promote the previous production build again.
