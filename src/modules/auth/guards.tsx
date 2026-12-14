import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { FullPageSpinner } from '@/components/ui/states'
import { useAuthStore } from '@/stores/authStore'
import { safeNext } from './safeNext'

export function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status)
  const location = useLocation()
  if (status === 'loading') return <FullPageSpinner />
  if (status === 'unauthenticated') {
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/entrar?next=${next}`} replace />
  }
  return children
}

export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status)
  const recovering = useAuthStore((s) => s.recovering)
  const location = useLocation()
  if (status === 'loading') return <FullPageSpinner />
  if (status === 'authenticated' && !recovering) {
    return <Navigate to={safeNext(new URLSearchParams(location.search).get('next'))} replace />
  }
  return children
}
