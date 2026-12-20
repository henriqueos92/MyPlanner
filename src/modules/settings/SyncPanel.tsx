import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useSyncLabel } from '@/components/navigation/useSyncLabel'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import { requestSync, retryFailedOperations } from '@/infrastructure/sync/runtime'
import { useSyncStatus } from '@/infrastructure/sync/SyncStatus'

const fmtBytes = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : n < 1024 ** 3 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${(n / 1024 ** 3).toFixed(2)} GB`

const LABEL: Record<string, string> = {
  event: 'eventos',
  task: 'tarefas',
  reminder: 'lembretes',
  category: 'categorias',
  notebook: 'cadernos',
  page: 'páginas',
  stroke: 'traços',
  item: 'imagens',
  media_upload: 'envios de imagem',
  outlook_event: 'eventos do Outlook',
}

/** Situação da sincronização e do armazenamento neste dispositivo. */
export function SyncPanel({ onWipe }: { onWipe: () => void }) {
  const sync = useSyncLabel()
  const { lastSyncedAt, failed, online } = useSyncStatus()
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null)
  const pendingByType = useLiveQuery(async () => {
    if (!hasLocalDb()) return []
    const counts = new Map<string, number>()
    for (const op of await getLocalDb().outbox.toArray()) counts.set(op.entityType, (counts.get(op.entityType) ?? 0) + 1)
    return [...counts.entries()]
  }, [])

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null))
    navigator.storage
      ?.estimate?.()
      .then((e) => setEstimate({ usage: e.usage ?? 0, quota: e.quota ?? 0 }))
      .catch(() => undefined)
  }, [])

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sincronização e dispositivo</CardTitle>
        <CardDescription>
          {sync.label}
          {lastSyncedAt && ` · última em ${new Date(lastSyncedAt).toLocaleTimeString('pt-BR')}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {pendingByType && pendingByType.length > 0 ? (
          <p>
            Aguardando envio:{' '}
            {pendingByType.map(([t, n]) => `${n} ${LABEL[t] ?? t}`).join(', ')}
            {!online && ' (serão enviados quando houver conexão)'}.
          </p>
        ) : (
          <p className="text-fg-muted">Nenhuma alteração pendente neste dispositivo.</p>
        )}
        <dl className="grid gap-1 text-fg-muted sm:grid-cols-2">
          <div>
            <dt className="inline">Armazenamento persistente: </dt>
            <dd className="inline text-fg">{persisted === null ? 'não suportado' : persisted ? 'ativo' : 'não concedido'}</dd>
          </div>
          {estimate && (
            <div>
              <dt className="inline">Espaço usado: </dt>
              <dd className="inline text-fg">
                {fmtBytes(estimate.usage)}
                {estimate.quota ? ` de ${fmtBytes(estimate.quota)}` : ''}
              </dd>
            </div>
          )}
        </dl>
        <p className="text-xs text-fg-muted">
          No iPad, instale o app na Tela de Início para maior durabilidade dos dados offline. O iPadOS não sincroniza com o
          app fechado: as alterações são enviadas ao abrir o app, ao reconectar e enquanto ele estiver em uso.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void requestSync()}>
            Sincronizar agora
          </Button>
          {failed > 0 && (
            <Button
              variant="outline"
              onClick={() =>
                void retryFailedOperations().then((n) => toast.success(`${n} alteração(ões) recolocada(s) na fila.`))
              }
            >
              Tentar novamente as falhas
            </Button>
          )}
          <Button variant="outline" onClick={onWipe}>
            Sair e apagar dados deste dispositivo
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
