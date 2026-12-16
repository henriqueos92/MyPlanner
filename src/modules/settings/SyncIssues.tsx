import { useLiveQuery } from 'dexie-react-hooks'
import { AlertTriangle } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import { localTable } from '@/infrastructure/database/tables'
import { ENTITIES, ENTITY_LABEL, type EntityType } from '@/infrastructure/sync/entities'
import { getConflictResolver, requestSync } from '@/infrastructure/sync/runtime'
import { MAX_ATTEMPTS } from '@/infrastructure/sync/SyncQueue'
import type { OutboxOperation } from '@/infrastructure/sync/types'
import { errorMessage } from '@/lib/utils'

interface Issue {
  op: OutboxOperation
  title: string
  localValue: Record<string, unknown> | undefined
}

const FIELD_LABEL: Record<string, string> = {
  title: 'Título',
  starts_at: 'Início',
  ends_at: 'Término',
  status: 'Status',
  priority: 'Prioridade',
  due_date: 'Vencimento',
  remind_at: 'Data',
  location: 'Local',
  name: 'Nome',
  body: 'Anotações',
  description: 'Descrição',
  notes: 'Observações',
  color: 'Cor',
  background: 'Fundo',
  recurrence_rule: 'Repetição',
  due_time: 'Hora',
  all_day: 'Dia inteiro',
  completed_at: 'Concluído em',
}

function display(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não'
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString('pt-BR')
  const text = String(v)
  return text.length > 160 ? `${text.slice(0, 160)}…` : text
}

/** Lista conflitos e falhas permanentes de sincronização, com decisão explícita do usuário. */
export function SyncIssues() {
  const [confirmDiscard, setConfirmDiscard] = useState<OutboxOperation | null>(null)
  const issues = useLiveQuery(async (): Promise<Issue[]> => {
    if (!hasLocalDb()) return []
    const db = getLocalDb()
    const ops = (await db.outbox.where('status').anyOf('conflict', 'failed').toArray()).filter(
      (o) => o.status === 'conflict' || o.attempts >= MAX_ATTEMPTS,
    )
    return Promise.all(
      ops.map(async (op) => {
        const local = (op.entityType === 'outlook_event'
          ? await db.externalEvents.get(op.entityId)
          : op.entityType in ENTITIES
            ? await localTable(db, op.entityType as EntityType).get(op.entityId)
            : undefined) as Record<string, unknown> | undefined
        const input = op.payload.input as { title?: string } | undefined
        const title = String(local?.title ?? local?.name ?? input?.title ?? op.payload.title ?? op.payload.name ?? 'Sem título')
        return { op, title, localValue: local }
      }),
    )
  }, [])

  if (!issues || issues.length === 0) return null

  async function run(action: () => Promise<void>, message: string) {
    try {
      await action()
      toast.success(message)
      void requestSync()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Card className="border-warning/60">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertTriangle className="size-4 text-warning" aria-hidden /> Alterações que precisam da sua decisão
        </CardTitle>
        <CardDescription>Nada foi sobrescrito. Escolha qual versão manter.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {issues.map(({ op, title }) => {
          const remote = op.conflictRemote
          const changed = Object.keys(op.payload).filter((k) => FIELD_LABEL[k])
          return (
            <div key={op.operationId} className="flex flex-col gap-2 rounded-md border border-border p-3">
              <p className="text-sm font-medium">
                {op.entityType === 'outlook_event' ? 'Evento do Outlook' : op.entityType === 'media_upload' ? 'Envio de imagem' : (ENTITY_LABEL[op.entityType as EntityType] ?? op.entityType)}: {title}
              </p>
              <p className="text-xs text-fg-muted">{op.error}</p>
              {op.status === 'conflict' && remote && changed.length > 0 && (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-fg-muted">
                      <th className="py-1 font-medium">Campo</th>
                      <th className="py-1 font-medium">Sua versão</th>
                      <th className="py-1 font-medium">No servidor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {changed.map((k) => (
                      <tr key={k} className="border-t border-border">
                        <td className="py-1 pr-2">{FIELD_LABEL[k]}</td>
                        <td className="whitespace-pre-wrap break-words py-1 pr-2 align-top">{display(op.payload[k])}</td>
                        <td className="whitespace-pre-wrap break-words py-1 align-top">{display(remote[k])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="flex flex-wrap gap-2">
                {op.status === 'conflict' ? (
                  <>
                    <Button size="sm" onClick={() => run(() => getConflictResolver().keepLocal(op), 'Sua versão será enviada.')}>
                      Manter minha versão
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => run(() => getConflictResolver().useRemote(op), 'Versão do servidor aplicada.')}>
                      Usar versão do servidor
                    </Button>
                  </>
                ) : (
                  <>
                    <Button size="sm" onClick={() => run(() => getConflictResolver().retry(op), 'Nova tentativa agendada.')}>
                      Tentar novamente
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setConfirmDiscard(op)}>
                      Descartar alteração
                    </Button>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </CardContent>
      <ConfirmDialog
        open={!!confirmDiscard}
        onOpenChange={(o) => !o && setConfirmDiscard(null)}
        title="Descartar esta alteração?"
        description="A alteração feita neste dispositivo será perdida e o registro voltará ao estado do servidor."
        confirmLabel="Descartar"
        destructive
        onConfirm={async () => {
          if (confirmDiscard) await getConflictResolver().discard(confirmDiscard)
          toast.success('Alteração descartada.')
        }}
      />
    </Card>
  )
}
