import { deleteLocalDb } from '@/infrastructure/database/local-db'
import { purgeWorkspacesExcept, startSyncRuntime, stopSyncRuntime } from '@/infrastructure/sync/runtime'
import { authService } from '@/services/auth/authService'
import { profileService } from '@/services/profile/profileService'
import { useAuthStore } from '@/stores/authStore'
import { useCalendarPrefs } from '@/stores/calendarPrefsStore'
import { useThemeStore } from '@/stores/themeStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'

let currentUserId: string | null = null

/** Prepara a sessão de um usuário: banco local próprio, sync, workspaces e preferências. */
async function activateUser(userId: string): Promise<void> {
  if (currentUserId === userId) return
  if (currentUserId && currentUserId !== userId) deactivateUser()
  currentUserId = userId
  useCalendarPrefs.getState().load(userId)
  await startSyncRuntime(userId)
  const settings = await profileService.getSettings(userId).catch(() => null)
  if (settings && useThemeStore.getState().preference !== settings.theme) {
    useThemeStore.getState().setPreference(settings.theme)
  }
  await useWorkspaceStore.getState().load(userId, settings?.active_workspace_id)
  const { workspaces, fromCache } = useWorkspaceStore.getState()
  if (!fromCache && workspaces.length > 0) await purgeWorkspacesExcept(workspaces.map((w) => w.id))
}

/** Limpa todo estado em memória do usuário anterior (troca de conta/logout). */
function deactivateUser(): void {
  currentUserId = null
  stopSyncRuntime()
  useWorkspaceStore.getState().reset()
}

/** Inicializa a autenticação e reage a mudanças de sessão. Retorna o cleanup. */
export function initAuthSession(): () => void {
  const store = useAuthStore.getState()

  const unsubscribe = authService.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') store.setRecovering(true)
    const userId = session?.user.id ?? null
    // Fora do callback para não bloquear o cliente Supabase (recomendação oficial).
    setTimeout(() => {
      if (userId) void activateUser(userId).finally(() => useAuthStore.getState().setSession(session))
      else {
        deactivateUser()
        useAuthStore.getState().setSession(null)
      }
    }, 0)
  })

  authService
    .getSession()
    .then(async (session) => {
      if (session) await activateUser(session.user.id)
      useAuthStore.getState().setSession(session)
    })
    .catch(() => useAuthStore.getState().setSession(null))

  return unsubscribe
}

/**
 * Encerra a sessão. Por padrão mantém os dados locais (isolados por usuário)
 * para que alterações pendentes não sejam perdidas. Com `wipeDevice`, apaga-os.
 */
export async function signOut({ wipeDevice = false } = {}): Promise<void> {
  const userId = currentUserId
  deactivateUser()
  try {
    await authService.signOut()
  } finally {
    useAuthStore.getState().setSession(null)
    if (wipeDevice && userId) await deleteLocalDb(userId)
  }
}
