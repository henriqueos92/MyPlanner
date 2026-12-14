import type { Session, User } from '@supabase/supabase-js'
import { create } from 'zustand'

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated'

interface AuthState {
  status: AuthStatus
  session: Session | null
  user: User | null
  /** true quando o usuário chegou por um link de recuperação de senha. */
  recovering: boolean
  setSession: (session: Session | null) => void
  setRecovering: (recovering: boolean) => void
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'loading',
  session: null,
  user: null,
  recovering: false,
  setSession: (session) =>
    set({ session, user: session?.user ?? null, status: session ? 'authenticated' : 'unauthenticated' }),
  setRecovering: (recovering) => set({ recovering }),
}))

export function requireUserId(): string {
  const id = useAuthStore.getState().user?.id
  if (!id) throw new Error('Usuário não autenticado')
  return id
}
