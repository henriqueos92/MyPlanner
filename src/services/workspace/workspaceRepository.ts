import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import type { WorkspaceMemberRow, WorkspaceRow } from '@/infrastructure/supabase/database.types'
import type { WorkspaceWithRole } from '@/types/workspace'

/** Cache local de workspaces (leitura offline). */
export const workspaceRepository = {
  async replaceAll(userId: string, workspaces: WorkspaceRow[], memberships: WorkspaceMemberRow[]): Promise<void> {
    if (!hasLocalDb()) return
    const db = getLocalDb()
    await db.transaction('rw', db.workspaces, db.members, async () => {
      await db.workspaces.clear()
      await db.workspaces.bulkPut(workspaces)
      await db.members.where('user_id').equals(userId).delete()
      await db.members.bulkPut(memberships.map((m) => ({ ...m, key: `${m.workspace_id}:${m.user_id}` })))
    })
  },

  async listWithRole(userId: string): Promise<WorkspaceWithRole[]> {
    if (!hasLocalDb()) return []
    const db = getLocalDb()
    const [workspaces, memberships] = await Promise.all([
      db.workspaces.toArray(),
      db.members.where('user_id').equals(userId).toArray(),
    ])
    return mergeWithRole(workspaces, memberships)
  },
}

export function mergeWithRole(workspaces: WorkspaceRow[], memberships: WorkspaceMemberRow[]): WorkspaceWithRole[] {
  const roleByWs = new Map(memberships.map((m) => [m.workspace_id, m.role]))
  return workspaces
    .filter((w) => !w.deleted_at && roleByWs.has(w.id))
    .map((w) => ({ ...w, role: roleByWs.get(w.id)! }))
    .sort((a, b) => {
      if (a.type === 'personal' && b.type !== 'personal') return -1
      if (b.type === 'personal' && a.type !== 'personal') return 1
      return a.name.localeCompare(b.name, 'pt-BR')
    })
}
