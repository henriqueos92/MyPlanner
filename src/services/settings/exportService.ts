import { getLocalDb } from '@/infrastructure/database/local-db'

/**
 * Exporta, em JSON, os dados do usuário guardados neste dispositivo (já sincronizados
 * com o servidor). Não inclui tokens nem arquivos de imagem — apenas a referência deles.
 */
export async function buildExport(): Promise<Record<string, unknown>> {
  const db = getLocalDb()
  const live = <T extends { deleted_at?: string | null }>(rows: T[]) => rows.filter((r) => !r.deleted_at)
  const [profiles, workspaces, members, categories, events, tasks, reminders, notebooks, pages, strokes, items, accounts, calendars, externalEvents, projects, goals, habits, habitLogs, pending] =
    await Promise.all([
      db.profiles.toArray(),
      db.workspaces.toArray(),
      db.members.toArray(),
      db.categories.toArray(),
      db.events.toArray(),
      db.tasks.toArray(),
      db.reminders.toArray(),
      db.notebooks.toArray(),
      db.pages.toArray(),
      db.strokes.toArray(),
      db.items.toArray(),
      db.accounts.toArray(),
      db.externalCalendars.toArray(),
      db.externalEvents.toArray(),
      db.projects.toArray(),
      db.goals.toArray(),
      db.habits.toArray(),
      db.habitLogs.toArray(),
      db.outbox.count(),
    ])
  return {
    format: 'my-planner-export',
    version: 1,
    exported_at: new Date().toISOString(),
    pending_changes_not_yet_synced: pending,
    profile: profiles.find((p) => p.id === db.userId) ?? null,
    workspaces: workspaces.filter((w) => !w.deleted_at),
    memberships: members.filter((m) => m.user_id === db.userId).map(({ key: _key, ...m }) => m),
    categories: live(categories),
    events: live(events),
    tasks: live(tasks),
    reminders: live(reminders),
    notebooks: live(notebooks),
    notebook_pages: live(pages),
    notebook_strokes: live(strokes),
    notebook_images: live(items),
    projects: live(projects),
    goals: live(goals),
    habits: live(habits),
    habit_logs: live(habitLogs),
    connected_accounts: accounts.map(({ scopes: _scopes, ...a }) => a),
    external_calendars: calendars,
    external_events: live(externalEvents),
  }
}

export async function downloadExport(): Promise<void> {
  const data = await buildExport()
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `my-planner-export-${new Date().toISOString().slice(0, 10)}.json`
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
