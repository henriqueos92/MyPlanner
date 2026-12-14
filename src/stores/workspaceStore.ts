import { create } from 'zustand'
import { profileService } from '@/services/profile/profileService'
import { workspaceService } from '@/services/workspace/workspaceService'
import type { WorkspaceWithRole } from '@/types/workspace'
import { errorMessage } from '@/lib/utils'

const activeKey = (userId: string) => `my-planner-active-ws:${userId}`

interface WorkspaceState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  fromCache: boolean
  workspaces: WorkspaceWithRole[]
  activeId: string | null
  load: (userId: string, preferredId?: string | null) => Promise<void>
  setActive: (userId: string, id: string) => void
  reset: () => void
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => ({
  status: 'idle',
  error: null,
  fromCache: false,
  workspaces: [],
  activeId: null,

  async load(userId, preferredId) {
    set({ status: get().workspaces.length ? 'ready' : 'loading', error: null })
    try {
      const { workspaces, fromCache } = await workspaceService.list(userId)
      const stored = localStorage.getItem(activeKey(userId))
      const candidates = [get().activeId, preferredId, stored]
      const activeId =
        candidates.find((id) => id && workspaces.some((w) => w.id === id)) ?? workspaces[0]?.id ?? null
      if (activeId) localStorage.setItem(activeKey(userId), activeId)
      set({ workspaces, fromCache, activeId, status: 'ready' })
    } catch (error) {
      set({ status: 'error', error: errorMessage(error) })
    }
  },

  setActive(userId, id) {
    if (!get().workspaces.some((w) => w.id === id)) return
    localStorage.setItem(activeKey(userId), id)
    set({ activeId: id })
    // Preferência sincronizada entre dispositivos; falha offline não bloqueia a troca.
    profileService.updateSettings(userId, { active_workspace_id: id }).catch(() => undefined)
  },

  reset() {
    set({ status: 'idle', error: null, workspaces: [], activeId: null, fromCache: false })
  },
}))

export function useActiveWorkspace(): WorkspaceWithRole | null {
  return useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.activeId) ?? null)
}
