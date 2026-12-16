import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo } from 'react'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import type { NotebookItemRow, NotebookPageRow, NotebookRow, NotebookStrokeRow } from '@/infrastructure/supabase/database.types'
import { ensureCached, mediaBlob } from '@/services/notebooks/mediaService'

const EMPTY: never[] = []

export function useNotebooks(workspaceId: string | null | undefined): NotebookRow[] {
  return (
    useLiveQuery(
      async () =>
        workspaceId && hasLocalDb()
          ? (await getLocalDb().notebooks.where('workspace_id').equals(workspaceId).toArray())
              .filter((n) => !n.deleted_at)
              .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
          : EMPTY,
      [workspaceId],
    ) ?? EMPTY
  )
}

export function useWorkspacePages(workspaceId: string | null | undefined): NotebookPageRow[] {
  return (
    useLiveQuery(
      async () =>
        workspaceId && hasLocalDb()
          ? (await getLocalDb().pages.where('workspace_id').equals(workspaceId).toArray()).filter((p) => !p.deleted_at)
          : EMPTY,
      [workspaceId],
    ) ?? EMPTY
  )
}

export function useNotebookPages(notebookId: string | undefined): NotebookPageRow[] | undefined {
  return useLiveQuery(
    async () =>
      notebookId && hasLocalDb()
        ? (await getLocalDb().pages.where('notebook_id').equals(notebookId).toArray())
            .filter((p) => !p.deleted_at)
            .sort((a, b) => a.sort_order - b.sort_order)
        : EMPTY,
    [notebookId],
  )
}

export function usePageStrokes(pageId: string | undefined): NotebookStrokeRow[] {
  return (
    useLiveQuery(
      async () =>
        pageId && hasLocalDb() ? (await getLocalDb().strokes.where('page_id').equals(pageId).toArray()).filter((s) => !s.deleted_at) : EMPTY,
      [pageId],
    ) ?? EMPTY
  )
}

export function usePageItems(pageId: string | undefined): NotebookItemRow[] {
  return (
    useLiveQuery(
      async () =>
        pageId && hasLocalDb() ? (await getLocalDb().items.where('page_id').equals(pageId).toArray()).filter((i) => !i.deleted_at) : EMPTY,
      [pageId],
    ) ?? EMPTY
  )
}

/** URLs locais (blob:) das imagens da página; baixa do Storage o que faltar. */
export function useMediaUrls(items: NotebookItemRow[]): Map<string, string> {
  const ids = useMemo(() => items.map((i) => i.id), [items])
  const entries = useLiveQuery(async () => (hasLocalDb() && ids.length ? getLocalDb().media.bulkGet(ids) : EMPTY), [ids.join(',')])
  const urls = useMemo(() => {
    const next = new Map<string, string>()
    for (const e of entries ?? []) if (e) next.set(e.id, URL.createObjectURL(mediaBlob(e)))
    return next
  }, [entries])
  useEffect(
    () => () => {
      for (const u of urls.values()) URL.revokeObjectURL(u)
    },
    [urls],
  )

  useEffect(() => {
    if (!entries) return
    const missing = items.filter((_, i) => !entries[i])
    for (const item of missing) void ensureCached(item).catch(() => undefined)
  }, [entries, items])

  return urls
}
