import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { getLocalDb } from '@/infrastructure/database/local-db'
import { syncedRepository } from '@/infrastructure/database/repositories/syncedRepository'
import type { NotebookPageRow, NotebookRow } from '@/infrastructure/supabase/database.types'

export const JOURNAL_TITLE = 'Diário'

/**
 * Id estável derivado de um texto (SHA-256 → formato UUID v8). Dois aparelhos que criam
 * offline o mesmo diário/página do mesmo dia geram o MESMO id: no envio vira uma
 * operação sobre o mesmo registro, não um duplicado.
 */
export async function stableId(seed: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`my-planner:${seed}`))).slice(0, 16)
  bytes[6] = (bytes[6] & 0x0f) | 0x80 // versão 8 (definida pela aplicação)
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // variante RFC 4122
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function dayPageTitle(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const title = format(new Date(y, m - 1, d, 12), "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR })
  return title.charAt(0).toUpperCase() + title.slice(1)
}

export async function findJournal(workspaceId: string): Promise<NotebookRow | undefined> {
  const notebooks = await getLocalDb().notebooks.where('workspace_id').equals(workspaceId).toArray()
  return notebooks.find((n) => n.kind === 'journal' && !n.deleted_at)
}

export async function findDayPage(notebookId: string, dateKey: string): Promise<NotebookPageRow | undefined> {
  const pages = await getLocalDb().pages.where('notebook_id').equals(notebookId).toArray()
  return pages.find((p) => p.page_date === dateKey && !p.deleted_at)
}

export const journalService = {
  /**
   * Abre (criando se preciso) a página do dia no Diário do workspace.
   * `canCreate` = false (leitor) só abre o que já existe.
   */
  async openDay(workspaceId: string, dateKey: string, canCreate: boolean): Promise<{ notebookId: string; pageId: string } | null> {
    let journal = await findJournal(workspaceId)
    if (!journal) {
      if (!canCreate) return null
      journal = await syncedRepository.create(
        'notebook',
        workspaceId,
        { title: JOURNAL_TITLE, description: 'Uma página por dia, aberta pela agenda.', color: '#E8C4A8', kind: 'journal', sort_order: -1 },
        await stableId(`journal:${workspaceId}`),
      )
    }
    let page = await findDayPage(journal.id, dateKey)
    if (!page) {
      if (!canCreate) return null
      // Ordena as páginas pela data (yyyymmdd).
      page = await syncedRepository.create(
        'page',
        workspaceId,
        { notebook_id: journal.id, title: dayPageTitle(dateKey), background: 'lined', page_date: dateKey, sort_order: Number(dateKey.replaceAll('-', '')) },
        await stableId(`day:${journal.id}:${dateKey}`),
      )
    }
    return { notebookId: journal.id, pageId: page.id }
  },
}
