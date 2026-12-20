import { deleteLocalDb } from '@/infrastructure/database/local-db'
import { purgeWorkspacesExcept, startSyncRuntime, stopSyncRuntime } from '@/infrastructure/sync/runtime'
import { authService } from '@/services/auth/authService'
import { profileService } from '@/services/profile/profileService'
import { useAuthStore } from '@/stores/authStore'
import { useCalendarPrefs } from '@/stores/calendarPrefsStore'
import { outlookService } from '@/services/outlook/outlookService'
import { normalizeAccent, useThemeStore } from '@/stores/themeStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'

let currentUserId: string | null = null

/** Prepara a sessão de um usuário: banco local próprio, sync, workspaces e preferências. */
async function activateUser(userId: string): Promise<void> {
  if (currentUserId === userId) return
  if (currentUserId && currentUserId !== userId) deactivateUser()
  currentUserId = userId
  useCalendarPrefs.getState().load(userId)
  useCalendarPrefs.setState({
    onSourcesChange: (prefs) => void outlookService.savePreferences(userId, prefs).catch(() => undefined),
  })
  void outlookService
    .loadPreferences()
    .then((p) => p && useCalendarPrefs.setState({ sourceMode: p.source_mode, hiddenSourceIds: p.hidden_source_ids }))
    .catch(() => undefined)

  // Banco local e preferências em paralelo: a tela inicial aparece mais rápido.
  const [, settings] = await Promise.all([
    startSyncRuntime(userId).catch((e) => {
      // O app continua utilizável online mesmo se o banco local falhar.
      console.error('Falha ao iniciar a camada offline', e)
    }),
    profileService.getSettings(userId).catch(() => null),
  ])
  if (settings && useThemeStore.getState().preference !== settings.theme) {
    useThemeStore.getState().setPreference(settings.theme)
  }
  if (settings && useThemeStore.getState().accent !== normalizeAccent(settings.accent)) {
    useThemeStore.getState().setAccent(normalizeAccent(settings.accent))
  }
  // Sempre carrega os workspaces; em caso de erro, a tela mostra "Tentar novamente".
  await useWorkspaceStore.getState().load(userId, settings?.active_workspace_id)
  const { workspaces, fromCache } = useWorkspaceStore.getState()
  if (!fromCache && workspaces.length > 0) await purgeWorkspacesExcept(workspaces.map((w) => w.id)).catch(() => undefined)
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
      if (userId)
        void activateUser(userId)
          .catch((e) => console.error('Falha ao ativar a sessão', e))
          .finally(() => useAuthStore.getState().setSession(session))
      else {
        deactivateUser()
        useAuthStore.getState().setSession(null)
      }
    }, 0)
  })

  authService
    .getSession()
    .then(async (session) => {
      if (session) await activateUser(session.user.id).catch((e) => console.error('Falha ao ativar a sessão', e))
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
