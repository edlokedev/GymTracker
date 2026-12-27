# Google sign-in

Gymmie signs in with Google only, through Supabase Auth. The app itself never
sees the Google client secret: Google sends the user back to Supabase, and
Supabase sends them on to the app's `/auth/callback`
(`src/routes/auth.callback.tsx`), which sets the session cookies.

## 1. Create the Google client

In the [Google Auth Platform console](https://console.cloud.google.com/auth/clients),
create an OAuth client of type **Web application**:

- **Authorized JavaScript origins:** the app's own addresses, e.g.
  `https://<your-domain>` and `http://localhost:3000`.
- **Authorized redirect URIs:** the Supabase callback, not the app's:
  `https://<project-ref>.supabase.co/auth/v1/callback`. The Supabase dashboard
  shows the exact address on the Google provider page.

## 2. Turn it on in Supabase

1. **Authentication → Providers → Google:** enable it and paste the client ID
   and client secret. They live here only, not in `.env` or in Vercel.
2. **Authentication → URL Configuration:**
   - **Site URL:** `https://<your-domain>`
   - **Redirect URLs:** `https://<your-domain>/auth/callback` and
     `http://localhost:3000/auth/callback`, plus any preview address you want
     to sign in on.

## 3. Try it

Fill in the Supabase values in `.env.local` (see `.env.example`), then run
`bun run dev`, open <http://localhost:3000> and sign in.

`VITE_SITE_URL` decides which address the sign-in returns to. Leave it unset
locally: the app then uses the address it is open on.

## With a local Supabase

See [deployment/supabase-local.md](deployment/supabase-local.md). The local
stack reads the Google client from `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`
and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` (`supabase/config.toml`), and its
Google redirect URI is `http://127.0.0.1:54321/auth/v1/callback`.
