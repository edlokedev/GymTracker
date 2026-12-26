import type { Session, User } from '@supabase/supabase-js'
import type React from 'react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { getSupabaseBrowserClient } from '../supabase/browser'

// Supabase-backed auth context. Google is the only sign-in provider. Components
// normally read it through `useAuth()` in ./index.ts; use `useSupabaseAuth()`
// for the raw Supabase `session` (e.g. its access_token).

interface SupabaseAuthContextType {
  user: User | null
  session: Session | null
  isAuthenticated: boolean
  isLoading: boolean
  signIn: () => Promise<void>
  signOut: () => Promise<void>
}

const SupabaseAuthContext = createContext<SupabaseAuthContextType | undefined>(undefined)

function resolveSiteUrl(): string {
  const fromEnv = import.meta.env.VITE_SITE_URL as string | undefined
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv.replace(/\/$/, '')
  }
  if (typeof window !== 'undefined') {
    return window.location.origin
  }
  // SSR fallback. Real value will be supplied by VITE_SITE_URL in production.
  return ''
}

export function SupabaseAuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    let unsubscribe: (() => void) | undefined

    // Hydrate from any persisted session in the browser cookies/local storage.
    getSupabaseBrowserClient()
      .then(async (supabase) => {
        const { data } = await supabase.auth.getSession()
        if (!mountedRef.current) return
        setSession(data.session ?? null)

        // Keep state in sync with login/logout/refresh events.
        const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
          if (!mountedRef.current) return
          setSession(next)
          setIsLoading(false)
        })
        unsubscribe = () => sub.subscription.unsubscribe()
      })
      .catch((error) => {
        console.error('Supabase getSession failed:', error)
      })
      .finally(() => {
        if (!mountedRef.current) return
        setIsLoading(false)
      })

    return () => {
      mountedRef.current = false
      unsubscribe?.()
    }
  }, [])

  const signIn = useCallback(async () => {
    const supabase = await getSupabaseBrowserClient()
    const redirectTo = `${resolveSiteUrl()}/auth/callback`
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    })
    if (error) {
      console.error('Supabase signInWithOAuth(google) failed:', error)
      throw error
    }
  }, [])

  const signOut = useCallback(async () => {
    const supabase = await getSupabaseBrowserClient()
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    } catch (error) {
      console.error('Supabase signOut failed:', error)
    } finally {
      if (mountedRef.current) {
        setSession(null)
      }
      if (typeof window !== 'undefined') {
        window.location.href = '/'
      }
    }
  }, [])

  const value = useMemo<SupabaseAuthContextType>(
    () => ({
      user: session?.user ?? null,
      session,
      isAuthenticated: !!session?.user,
      isLoading,
      signIn,
      signOut,
    }),
    [session, isLoading, signIn, signOut],
  )

  return <SupabaseAuthContext.Provider value={value}>{children}</SupabaseAuthContext.Provider>
}

export function useSupabaseAuth() {
  const ctx = useContext(SupabaseAuthContext)
  if (ctx === undefined) {
    throw new Error('useSupabaseAuth must be used within a <SupabaseAuthProvider>')
  }
  return ctx
}

export type { SupabaseAuthContextType }
