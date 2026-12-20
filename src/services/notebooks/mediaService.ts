import { getLocalDb, hasLocalDb, type MediaEntry, type PlannerLocalDb } from '@/infrastructure/database/local-db'
import { getSupabase } from '@/infrastructure/supabase/client'
import type { NotebookItemRow } from '@/infrastructure/supabase/database.types'
import type { OutboxOperation, PushResult, SyncTransport } from '@/infrastructure/sync/types'

export const MEDIA_BUCKET = 'notebook-media'
const MAX_SIDE = 1600

/** Reduz imagens grandes (fotos do iPad) antes de guardar e enviar. */
export async function prepareImage(file: Blob): Promise<{ blob: Blob; mime: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  if (scale === 1 && (file.type === 'image/jpeg' || file.type === 'image/webp') && file.size < 2_000_000) {
    bitmap.close()
    return { blob: file, mime: file.type, width, height }
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Não foi possível processar a imagem'))), mime, 0.85),
  )
  return { blob, mime, width, height }
}

export function mediaPath(workspaceId: string, pageId: string, itemId: string, mime: string): string {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : mime === 'image/gif' ? 'gif' : 'jpg'
  return `${workspaceId}/${pageId}/${itemId}.${ext}`
}

/** Garante a imagem no dispositivo: baixa do Storage (autenticado) e guarda em cache. */
export async function ensureCached(item: Pick<NotebookItemRow, 'id' | 'storage_path' | 'mime_type'>): Promise<void> {
  if (!hasLocalDb()) return
  const db = getLocalDb()
  if (await db.media.get(item.id)) return
  const { data, error } = await getSupabase().storage.from(MEDIA_BUCKET).download(item.storage_path)
  if (error || !data) throw new Error(error?.message ?? 'Imagem indisponível')
  await db.media.put({ id: item.id, path: item.storage_path, mime: item.mime_type, data: await data.arrayBuffer(), uploaded: true, cachedAt: new Date().toISOString() })
}

export async function saveLocalMedia(entry: Omit<MediaEntry, 'cachedAt' | 'uploaded' | 'data'> & { blob: Blob }): Promise<void> {
  const { blob, ...rest } = entry
  await getLocalDb().media.put({ ...rest, data: await blob.arrayBuffer(), uploaded: false, cachedAt: new Date().toISOString() })
}

export function mediaBlob(entry: Pick<MediaEntry, 'data' | 'mime'>): Blob {
  return new Blob([entry.data], { type: entry.mime })
}

/** Envia arquivos pendentes ao Storage (operações `media_upload` da outbox). */
export function createMediaTransport(db: PlannerLocalDb): SyncTransport {
  return {
    async push(op: OutboxOperation): Promise<PushResult> {
      const entry = await db.media.get(op.entityId)
      if (!entry) return { status: 'applied' } // imagem removida antes do envio
      if (entry.uploaded) return { status: 'applied' }
      const { error } = await getSupabase().storage.from(MEDIA_BUCKET).upload(entry.path, mediaBlob(entry), {
        contentType: entry.mime,
        upsert: false,
      })
      if (error) {
        const status = Number((error as { statusCode?: string | number }).statusCode ?? 0)
        if (status === 409 || /exists/i.test(error.message)) {
          await db.media.update(entry.id, { uploaded: true })
          return { status: 'applied' }
        }
        if (status >= 400 && status < 500 && status !== 429) return { status: 'rejected', message: error.message }
        throw new Error(error.message)
      }
      await db.media.update(entry.id, { uploaded: true })
      return { status: 'applied' }
    },
  }
}
