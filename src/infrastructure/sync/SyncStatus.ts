import { create } from 'zustand'

export type SyncPhase = 'idle' | 'syncing' | 'error' | 'offline'

export interface SyncStatusState {
  online: boolean
  phase: SyncPhase
  pending: number
  failed: number
  conflicts: number
  lastSyncedAt: string | null
  lastError: string | null
  set: (patch: Partial<Omit<SyncStatusState, 'set'>>) => void
}

export const useSyncStatus = create<SyncStatusState>((set) => ({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  phase: 'idle',
  pending: 0,
  failed: 0,
  conflicts: 0,
  lastSyncedAt: null,
  lastError: null,
  set: (patch) => set(patch),
}))
