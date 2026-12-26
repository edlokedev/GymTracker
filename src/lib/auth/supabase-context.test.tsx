import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SupabaseAuthProvider, useSupabaseAuth } from './supabase-context'

const signInWithOAuth = vi.hoisted(() => vi.fn())

vi.mock('../supabase/browser', () => ({
  getSupabaseBrowserClient: async () => ({
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithOAuth,
    },
  }),
}))

function SignInButton() {
  const { signIn } = useSupabaseAuth()
  return (
    <button type="button" onClick={() => signIn()}>
      go
    </button>
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

it('signs in with Google and returns to the auth callback', async () => {
  vi.stubEnv('VITE_SITE_URL', 'https://gymmie.example/')
  signInWithOAuth.mockResolvedValue({ error: null })
  render(
    <SupabaseAuthProvider>
      <SignInButton />
    </SupabaseAuthProvider>,
  )

  screen.getByRole('button', { name: 'go' }).click()

  await waitFor(() =>
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: 'https://gymmie.example/auth/callback' },
    }),
  )
})
