import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { appUrl } from '@/lib/env'
import { getSupabase } from '@/infrastructure/supabase/client'
import { AppError, toAppError } from '@/infrastructure/supabase/errors'

export interface SignUpInput {
  fullName: string
  email: string
  password: string
}

export type SignUpResult = { status: 'signed-in' } | { status: 'confirm-email' }

export const authService = {
  async getSession(): Promise<Session | null> {
    const { data, error } = await getSupabase().auth.getSession()
    if (error) throw toAppError(error)
    return data.session
  },

  onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void): () => void {
    const { data } = getSupabase().auth.onAuthStateChange(callback)
    return () => data.subscription.unsubscribe()
  },

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw toAppError(error)
  },

  async signUp({ fullName, email, password }: SignUpInput): Promise<SignUpResult> {
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: fullName.trim() },
        emailRedirectTo: `${appUrl()}/`,
      },
    })
    if (error) throw toAppError(error)
    // Supabase devolve usuário sem identidades quando o e-mail já existe (anti-enumeração).
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      throw new AppError('Já existe uma conta com este e-mail.', 'user_already_exists')
    }
    return data.session ? { status: 'signed-in' } : { status: 'confirm-email' }
  },

  async signOut(): Promise<void> {
    const { error } = await getSupabase().auth.signOut({ scope: 'local' })
    if (error) throw toAppError(error)
  },

  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${appUrl()}/redefinir-senha`,
    })
    if (error) throw toAppError(error)
  },

  async updatePassword(password: string): Promise<void> {
    const { error } = await getSupabase().auth.updateUser({ password })
    if (error) throw toAppError(error)
  },

  /** Exclusão definitiva da conta via Edge Function (requer service role no backend). */
  async deleteAccount(): Promise<void> {
    const { error } = await getSupabase().functions.invoke('delete-account', { method: 'POST' })
    if (error) {
      const context = (error as { context?: Response }).context
      if (context && typeof context.json === 'function') {
        const body = (await context.json().catch(() => null)) as { error?: string } | null
        if (body?.error) throw new AppError(body.error)
      }
      throw toAppError(error)
    }
  },
}
