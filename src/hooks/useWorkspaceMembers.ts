import { useEffect, useState } from 'react'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import { workspaceService } from '@/services/workspace/workspaceService'
import type { WorkspaceMember } from '@/types/workspace'

/** Membros do workspace (online, com cópia local para uso offline). */
export function useWorkspaceMembers(workspaceId: string | null | undefined): WorkspaceMember[] {
  const [members, setMembers] = useState<WorkspaceMember[]>([])
  useEffect(() => {
    if (!workspaceId || !hasLocalDb()) return
    let cancelled = false
    const cacheKey = `members:${workspaceId}`
    getLocalDb()
      .meta.get(cacheKey)
      .then((c) => !cancelled && c && setMembers(c.value as WorkspaceMember[]))
      .catch(() => undefined)
    workspaceService
      .listMembers(workspaceId)
      .then(async (m) => {
        if (cancelled) return
        setMembers(m)
        if (hasLocalDb()) await getLocalDb().meta.put({ key: cacheKey, value: m })
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [workspaceId])
  return members
}
