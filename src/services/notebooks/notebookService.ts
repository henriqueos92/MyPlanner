import { packPoints, unpackPoints, type CanvasCommand, type CanvasStroke, type PageBackground } from '@/canvas/types'
import { getLocalDb } from '@/infrastructure/database/local-db'
import { syncedRepository } from '@/infrastructure/database/repositories/syncedRepository'
import type { NotebookItemRow, NotebookPageRow, NotebookRow, NotebookStrokeRow } from '@/infrastructure/supabase/database.types'
import { requestSync } from '@/infrastructure/sync/runtime'
import { SyncQueue } from '@/infrastructure/sync/SyncQueue'
import { mediaPath, prepareImage, saveLocalMedia } from './mediaService'

export const BACKGROUND_LABEL: Record<PageBackground, string> = {
  blank: 'Em branco',
  lined: 'Pautada',
  grid: 'Quadriculada',
  dotted: 'Pontilhada',
}

export function strokeFromRow(row: NotebookStrokeRow): CanvasStroke {
  return { id: row.id, tool: row.tool, color: row.color, width: row.width, points: unpackPoints(row.points), sortOrder: row.sort_order }
}

export const notebookService = {
  async createNotebook(workspaceId: string, values: { title: string; color: string; description?: string; categoryId?: string | null }) {
    const notebook = await syncedRepository.create('notebook', workspaceId, {
      title: values.title.trim(),
      color: values.color,
      description: values.description ?? '',
      category_id: values.categoryId ?? null,
      sort_order: Date.now(),
    } as never)
    await this.createPage(workspaceId, notebook.id, { background: 'lined' }, 1)
    return notebook
  },

  updateNotebook(id: string, patch: Partial<Pick<NotebookRow, 'title' | 'color' | 'description' | 'category_id'>>) {
    return syncedRepository.update('notebook', id, patch as never)
  },

  deleteNotebook(id: string) {
    return syncedRepository.remove('notebook', id)
  },

  createPage(workspaceId: string, notebookId: string, values: { background: PageBackground; title?: string }, sortOrder: number) {
    return syncedRepository.create('page', workspaceId, {
      notebook_id: notebookId,
      title: values.title ?? '',
      background: values.background,
      sort_order: sortOrder,
    } as never)
  },

  updatePage(id: string, patch: Partial<Pick<NotebookPageRow, 'title' | 'body' | 'background' | 'text_font'>>) {
    return syncedRepository.update('page', id, patch as never)
  },

  deletePage(id: string) {
    return syncedRepository.remove('page', id)
  },

  /** Troca a posição com a página vizinha. */
  async movePage(pages: NotebookPageRow[], pageId: string, direction: -1 | 1) {
    const ordered = [...pages].sort((a, b) => a.sort_order - b.sort_order)
    const i = ordered.findIndex((p) => p.id === pageId)
    const j = i + direction
    if (i < 0 || j < 0 || j >= ordered.length) return
    const a = ordered[i]
    const b = ordered[j]
    const orderA = a.sort_order === b.sort_order ? b.sort_order + direction : b.sort_order
    await syncedRepository.update('page', a.id, { sort_order: orderA } as never)
    await syncedRepository.update('page', b.id, { sort_order: a.sort_order } as never)
  },

  /** Duplica a página com texto, traços e imagens (novos ids). */
  async duplicatePage(page: NotebookPageRow, pages: NotebookPageRow[]) {
    const db = getLocalDb()
    const next = pages.filter((p) => p.sort_order > page.sort_order).sort((a, b) => a.sort_order - b.sort_order)[0]
    const sortOrder = next ? (page.sort_order + next.sort_order) / 2 : page.sort_order + 1
    const copy = await syncedRepository.create('page', page.workspace_id, {
      notebook_id: page.notebook_id,
      title: page.title ? `${page.title} (cópia)` : '',
      body: page.body,
      background: page.background,
      width: page.width,
      height: page.height,
      sort_order: sortOrder,
    } as never)
    const strokes = (await db.strokes.where('page_id').equals(page.id).toArray()).filter((s) => !s.deleted_at)
    for (const s of strokes) {
      await syncedRepository.create('stroke', page.workspace_id, {
        page_id: copy.id,
        tool: s.tool,
        color: s.color,
        width: s.width,
        points: s.points,
        sort_order: s.sort_order,
      } as never)
    }
    const items = (await db.items.where('page_id').equals(page.id).toArray()).filter((i) => !i.deleted_at)
    for (const it of items) {
      const id = crypto.randomUUID()
      const media = await db.media.get(it.id)
      if (media) await db.media.put({ ...media, id })
      await syncedRepository.create(
        'item',
        page.workspace_id,
        { page_id: copy.id, kind: 'image', storage_path: it.storage_path, mime_type: it.mime_type, x: it.x, y: it.y, w: it.w, h: it.h, sort_order: it.sort_order } as never,
        id,
      )
    }
    return copy
  },

  /** Persiste um comando do canvas (novo, desfeito ou refeito) como operações de sincronização. */
  async applyCanvasCommand(workspaceId: string, pageId: string, command: CanvasCommand): Promise<void> {
    const db = getLocalDb()
    if (command.type === 'add') {
      for (const s of command.strokes) {
        const existing = await db.strokes.get(s.id)
        if (existing?.deleted_at) await syncedRepository.restore('stroke', s.id)
        else if (!existing) {
          await syncedRepository.create(
            'stroke',
            workspaceId,
            { page_id: pageId, tool: s.tool, color: s.color, width: s.width, points: packPoints(s.points), sort_order: s.sortOrder } as never,
            s.id,
          )
        }
      }
    } else if (command.type === 'remove') {
      for (const s of command.strokes) await syncedRepository.remove('stroke', s.id)
    } else {
      for (const id of command.strokeIds) {
        const row = await db.strokes.get(id)
        if (!row || row.deleted_at) continue
        const moved = row.points.map(([x, y, p, t]) => [Math.round((x + command.dx) * 100) / 100, Math.round((y + command.dy) * 100) / 100, p, t])
        await syncedRepository.update('stroke', id, { points: moved } as never)
      }
      for (const id of command.imageIds) {
        const row = await db.items.get(id)
        if (!row || row.deleted_at) continue
        await syncedRepository.update('item', id, { x: row.x + command.dx, y: row.y + command.dy } as never)
      }
    }
  },

  /** Insere uma imagem: guarda no dispositivo, agenda o envio e cria o item na página. */
  async addImage(page: NotebookPageRow, file: File, center: { x: number; y: number }): Promise<void> {
    const prepared = await prepareImage(file)
    const id = crypto.randomUUID()
    const path = mediaPath(page.workspace_id, page.id, id, prepared.mime)
    const maxW = Math.min(500, page.width * 0.8)
    const w = Math.min(maxW, prepared.width)
    const h = (prepared.height / prepared.width) * w
    const db = getLocalDb()
    await saveLocalMedia({ id, path, mime: prepared.mime, blob: prepared.blob })
    await new SyncQueue(db).enqueue({ entityId: id, entityType: 'media_upload', operationType: 'create', workspaceId: page.workspace_id, payload: { path } })
    await syncedRepository.create(
      'item',
      page.workspace_id,
      {
        page_id: page.id,
        kind: 'image',
        storage_path: path,
        mime_type: prepared.mime,
        x: Math.max(0, center.x - w / 2),
        y: Math.max(0, center.y - h / 2),
        w,
        h,
        sort_order: Date.now(),
      } as never,
      id,
    )
    void requestSync()
  },

  removeItem(item: Pick<NotebookItemRow, 'id'>) {
    return syncedRepository.remove('item', item.id)
  },

  /** Ajusta tamanho, recorte e giro de uma imagem (o arquivo original não muda). */
  updateImage(id: string, e: { x: number; y: number; w: number; h: number; rotation: number; crop: { x: number; y: number; w: number; h: number } }) {
    const r = (n: number) => Math.round(n * 10_000) / 10_000
    return syncedRepository.update('item', id, {
      x: e.x,
      y: e.y,
      w: e.w,
      h: e.h,
      rotation: e.rotation,
      crop_x: r(e.crop.x),
      crop_y: r(e.crop.y),
      crop_w: r(Math.min(e.crop.w, 1 - e.crop.x)),
      crop_h: r(Math.min(e.crop.h, 1 - e.crop.y)),
    } as never)
  },
}
