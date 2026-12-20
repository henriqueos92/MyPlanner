import { AlertTriangle, ArrowLeft, Building2, CalendarCheck, Link2Off, PenLine, Plus, RefreshCw, User } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { EmptyState } from '@/components/ui/states'
import { useOutlookAccounts } from '@/hooks/useCalendarSources'
import { useSyncStatus } from '@/infrastructure/sync/SyncStatus'
import type { AccountKind, ConnectedAccountRow } from '@/infrastructure/supabase/database.types'
import { requestSync } from '@/infrastructure/sync/runtime'
import { CONNECT_ERRORS, outlookService } from '@/services/outlook/outlookService'
import { errorMessage } from '@/lib/utils'
import { OUTLOOK_OAUTH_ENABLED, OUTLOOK_WRITE_ENABLED } from '@/services/outlook/config'

const COLORS = ['#BBC9D2', '#A3B5A5', '#D6C5AA', '#D9C5C0', '#B9C5A6', '#C8C1D8', '#E4C6A5', '#D7CBAF']
const fmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

type ConnectMode = 'link' | 'microsoft'

function ConnectDialog({ open, onOpenChange, initialKind }: { open: boolean; onOpenChange: (o: boolean) => void; initialKind: AccountKind }) {
  const [mode, setMode] = useState<ConnectMode>('link')
  const [kind, setKind] = useState<AccountKind>(initialKind)
  const [label, setLabel] = useState(initialKind === 'personal' ? 'Outlook pessoal' : 'Outlook corporativo')
  const [url, setUrl] = useState('')
  const [write, setWrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const online = useSyncStatus((s) => s.online)

  async function go() {
    setBusy(true)
    try {
      if (mode === 'microsoft') {
        await outlookService.connect({ kind, label: label.trim(), write: OUTLOOK_WRITE_ENABLED && write })
        return // o navegador vai para a Microsoft
      }
      const result = await outlookService.connectFeed({ url, kind, label })
      toast.success(
        result.events > 0
          ? `Calendário "${result.name}" conectado: ${result.events} compromisso(s) importado(s).`
          : `Calendário "${result.name}" conectado. Nenhum compromisso no período (60 dias para trás e 13 meses para frente).`,
      )
      onOpenChange(false)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      if (mode === 'link') setBusy(false)
    }
  }

  const ready = online && !!label.trim() && (mode === 'microsoft' || !!url.trim())

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Conectar calendário"
        description="Somente leitura: reuniões, aniversários e feriados aparecem no planner; nada do que você cria aqui vai para o Outlook."
      >
        <div className="flex flex-col gap-4">
          <FormField label="Tipo de agenda">
            <NativeSelect
              value={kind}
              onChange={(e) => {
                const k = e.target.value as AccountKind
                setKind(k)
                setLabel(k === 'personal' ? 'Outlook pessoal' : 'Outlook corporativo')
              }}
            >
              <option value="personal">Pessoal</option>
              <option value="work">Corporativa (trabalho)</option>
            </NativeSelect>
          </FormField>
          <FormField label="Nome exibido" hint="Como esta agenda aparece nos filtros e nos eventos.">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} />
          </FormField>

          {mode === 'link' ? (
            <>
              <FormField label="Link do calendário (ICS)" hint="Começa com https:// ou webcal:// e termina em .ics.">
                <Input
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  placeholder="https://outlook.office365.com/owa/calendar/…/calendar.ics"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                />
              </FormField>
              <details className="rounded-md bg-surface-secondary p-3 text-sm">
                <summary className="cursor-pointer font-medium">Como gerar o link no Outlook</summary>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-fg-muted">
                  <li>Abra o Outlook na web (outlook.office.com ou outlook.live.com) com a conta desejada.</li>
                  <li>Configurações (engrenagem) → Calendário → Calendários compartilhados.</li>
                  <li>Em “Publicar um calendário”, escolha o calendário e “Pode exibir todos os detalhes”.</li>
                  <li>Clique em Publicar e copie o link <strong>ICS</strong> (não o HTML).</li>
                </ol>
                <p className="mt-2 text-xs text-fg-muted">
                  Quem tiver o link consegue ver a agenda: o My Planner o guarda cifrado no servidor e nunca o exibe de novo.
                  Para revogar, desfaça a publicação no Outlook. Mudanças no Outlook podem levar de minutos a algumas horas
                  para aparecer.
                </p>
              </details>
            </>
          ) : OUTLOOK_WRITE_ENABLED ? (
            <label className="flex items-start justify-between gap-4 rounded-md bg-surface-secondary p-3 text-sm">
              <span>
                <span className="block font-medium">Permitir criar e editar eventos</span>
                <span className="block text-xs text-fg-muted">
                  Pede a permissão Calendars.ReadWrite. Sem ela, os eventos desta conta ficam somente para leitura.
                </span>
              </span>
              <Switch checked={write} onCheckedChange={setWrite} aria-label="Permitir criar e editar eventos" />
            </label>
          ) : (
            <p className="rounded-md bg-surface-secondary p-3 text-sm">
              <span className="block font-medium">Login da Microsoft — somente leitura</span>
              <span className="block text-xs text-fg-muted">
                Atualiza em segundos. O My Planner acessa somente calendários — nunca e-mails, contatos ou arquivos.
              </span>
            </p>
          )}
          {mode === 'microsoft' && kind === 'work' && (
            <p className="text-xs text-fg-muted">
              Algumas empresas exigem aprovação do administrador para aplicativos externos. Se aparecer essa mensagem, o TI
              precisa conceder consentimento ao My Planner.
            </p>
          )}
          {OUTLOOK_OAUTH_ENABLED && (
            <button
              type="button"
              className="w-fit text-sm font-medium text-primary underline-offset-4 hover:underline"
              onClick={() => setMode(mode === 'link' ? 'microsoft' : 'link')}
            >
              {mode === 'link' ? 'Usar login da Microsoft (atualiza em tempo real)' : 'Usar link do calendário (ICS)'}
            </button>
          )}
          {!online && <Alert tone="info">Conecte-se à internet para adicionar uma agenda.</Alert>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={() => void go()} loading={busy} disabled={!ready}>
            {mode === 'link' ? 'Conectar calendário' : 'Continuar para a Microsoft'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AccountCard({ account, calendars }: { account: ConnectedAccountRow; calendars: ReturnType<typeof useOutlookAccounts>['calendars'] }) {
  const [label, setLabel] = useState(account.label)
  const [syncing, setSyncing] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const own = calendars.filter((c) => c.connected_account_id === account.id).sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.name.localeCompare(b.name, 'pt-BR'))
  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)))

  async function syncNow() {
    setSyncing(true)
    try {
      const [r] = await outlookService.syncNow({ accountId: account.id, refreshCalendars: true })
      if (r && !r.ok) toast.error(r.error ?? 'Falha ao sincronizar')
      else toast.success('Agenda sincronizada.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <Card role="region" aria-label={`Conta ${account.label || account.email}`}>
      <CardHeader className="flex-row items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-md" style={{ backgroundColor: account.color }}>
          {account.account_kind === 'personal' ? <User className="size-5 text-[#343a35]" /> : <Building2 className="size-5 text-[#343a35]" />}
        </span>
        <div className="min-w-0 flex-1">
          <CardTitle className="truncate">{account.label || account.email}</CardTitle>
          <CardDescription className="truncate">
            {account.provider === 'ics' ? `Link de calendário · ${account.display_name || 'Calendário'}` : account.email}
          </CardDescription>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Badge>{account.account_kind === 'personal' ? 'Pessoal' : 'Corporativa'}</Badge>
            <Badge tone={OUTLOOK_WRITE_ENABLED && account.can_write ? 'primary' : 'neutral'}>{OUTLOOK_WRITE_ENABLED && account.can_write ? 'Leitura e escrita' : 'Somente leitura'}</Badge>
            {account.status === 'needs_reauth' && <Badge tone="danger">Reconexão necessária</Badge>}
            {account.status === 'error' && <Badge tone="warning">Erro na sincronização</Badge>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {account.last_error && (
          <Alert tone="error">
            {account.last_error}
            {account.status === 'needs_reauth' && account.provider !== 'ics' && (
              <Button
                size="sm"
                variant="outline"
                className="mt-2"
                onClick={() => run(outlookService.connect({ kind: account.account_kind, label: account.label, write: OUTLOOK_WRITE_ENABLED && account.can_write, loginHint: account.email }))}
              >
                Reconectar
              </Button>
            )}
          </Alert>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Nome exibido">
            <Input
              value={label}
              maxLength={60}
              onChange={(e) => setLabel(e.target.value)}
              onBlur={() => label.trim() && label !== account.label && run(outlookService.updateAccount(account.id, { label: label.trim() }))}
            />
          </FormField>
          <FormField label="Classificação">
            <NativeSelect
              value={account.account_kind}
              onChange={(e) => run(outlookService.updateAccount(account.id, { account_kind: e.target.value as AccountKind }))}
            >
              <option value="personal">Pessoal</option>
              <option value="work">Corporativa</option>
            </NativeSelect>
          </FormField>
        </div>

        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Calendários</p>
          <p className="text-xs text-fg-muted">Marque os que devem aparecer no My Planner. Toque na cor para personalizá-la.</p>
          <ul className="mt-1 flex flex-col divide-y divide-border rounded-md border border-border">
            {own.length === 0 && <li className="p-3 text-sm text-fg-muted">Nenhum calendário encontrado ainda. Sincronize a conta.</li>}
            {own.map((cal) => (
              <li key={cal.id} className="flex flex-wrap items-center gap-x-2 pb-2 pr-3 sm:flex-nowrap sm:pb-0">
                <Checkbox
                  checked={cal.is_selected}
                  onChange={() => run(outlookService.updateCalendar(cal.id, { is_selected: !cal.is_selected }))}
                  color={cal.color}
                  aria-label={`Exibir ${cal.name}`}
                />
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block truncate text-sm">
                    {cal.name} {cal.is_default && <span className="text-xs text-fg-muted">(principal)</span>}
                  </span>
                  <span className="block text-xs text-fg-muted">
                    {OUTLOOK_WRITE_ENABLED && cal.can_edit ? 'Pode criar eventos' : 'Somente leitura'}
                    {cal.last_synced_at && ` · sincronizado ${fmt.format(new Date(cal.last_synced_at))}`}
                    {cal.sync_status === 'error' && ' · erro'}
                  </span>
                </span>
                <div className="ml-11 flex shrink-0 gap-1 sm:ml-0" role="group" aria-label={`Cor de ${cal.name}`}>
                  {COLORS.slice(0, 4).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Cor ${c}`}
                      aria-pressed={cal.color.toUpperCase() === c}
                      onClick={() => run(outlookService.updateCalendar(cal.id, { color: c }))}
                      className={`size-7 rounded-full ${cal.color.toUpperCase() === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-surface' : ''}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label={`Outra cor para ${cal.name}`}
                    value={cal.color}
                    onChange={(e) => run(outlookService.updateCalendar(cal.id, { color: e.target.value.toUpperCase() }))}
                    className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-fg-muted">
          {account.last_synced_at ? `Última sincronização: ${fmt.format(new Date(account.last_synced_at))}` : 'Ainda não sincronizada.'}
        </p>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void syncNow()} loading={syncing}>
            <RefreshCw /> Sincronizar agora
          </Button>
          {OUTLOOK_WRITE_ENABLED && !account.can_write && (
            <Button
              variant="outline"
              onClick={() => run(outlookService.connect({ kind: account.account_kind, label: account.label, write: true, loginHint: account.email }))}
            >
              <PenLine /> Permitir criar eventos
            </Button>
          )}
          <Button variant="ghost" onClick={() => setConfirmOpen(true)}>
            <Link2Off /> Desconectar
          </Button>
        </div>
      </CardContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Desconectar ${account.label || account.email}?`}
        description="Os calendários e eventos importados desta conta deixarão de aparecer no My Planner. Nada é excluído do Outlook, e as outras contas não são afetadas. Para remover o acesso também na Microsoft, revogue o aplicativo em account.microsoft.com (pessoal) ou myapps.microsoft.com (corporativa)."
        confirmLabel="Desconectar"
        destructive
        onConfirm={async () => {
          await outlookService.disconnect(account.id)
          toast.success('Conta desconectada.')
        }}
      />
    </Card>
  )
}

export function ConnectedAccountsPage() {
  const { accounts, calendars } = useOutlookAccounts()
  const [params, setParams] = useSearchParams()
  const [connectKind, setConnectKind] = useState<AccountKind | null>(null)
  // Retorno do OAuth (?outlook=connected|error&reason=...).
  const [notice] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(() => {
    const result = params.get('outlook')
    if (!result) return null
    if (result === 'connected') {
      return params.get('write') === 'denied'
        ? { tone: 'info', text: 'Conta conectada somente para leitura: a permissão de escrita não foi concedida.' }
        : { tone: 'success', text: 'Conta conectada. A primeira sincronização pode levar alguns instantes.' }
    }
    return { tone: 'error', text: CONNECT_ERRORS[params.get('reason') ?? 'failed'] ?? CONNECT_ERRORS.failed }
  })
  const handled = useRef(false)

  useEffect(() => {
    if (handled.current || !params.get('outlook')) return
    handled.current = true
    if (params.get('outlook') === 'connected') {
      void requestSync()
      void outlookService.syncNow({ accountId: params.get('account') ?? undefined }).catch(() => undefined)
    }
    setParams({}, { replace: true })
  }, [params, setParams])

  // No iPad (app instalado), o login pode abrir numa janela separada: ao voltar, atualiza.
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && void requestSync()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  return (
    <div className="flex flex-col gap-6">
      <Link to="/configuracoes" className="inline-flex w-fit items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> Configurações
      </Link>
      <PageHeader
        title="Contas conectadas"
        description="Veja no planner as agendas do Outlook pessoal e corporativo (somente leitura), sem misturar as origens."
        actions={
          accounts.length > 0 && (
            <Button onClick={() => setConnectKind('work')}>
              <Plus /> Conectar agenda
            </Button>
          )
        }
      />
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

      {accounts.length === 0 ? (
        <Card>
          <EmptyState
            icon={CalendarCheck}
            title="Nenhuma conta conectada"
            description="Conecte quantas agendas quiser. Seus compromissos aparecem juntos na agenda do planner, cada um com a cor e a origem da sua conta."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => setConnectKind('personal')}>
                  <User /> Outlook pessoal
                </Button>
                <Button variant="outline" onClick={() => setConnectKind('work')}>
                  <Building2 /> Outlook corporativo
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {accounts.map((a) => (
            <AccountCard key={a.id} account={a} calendars={calendars} />
          ))}
        </div>
      )}

      <Card className="shadow-none">
        <CardContent className="flex gap-3 pt-5 text-sm text-fg-muted">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <p>
            O My Planner apenas lê seus calendários. Links de calendário e tokens da Microsoft ficam criptografados no
            servidor e nunca chegam a este dispositivo; nada do que você cria no planner é enviado ao Outlook.
          </p>
        </CardContent>
      </Card>

      {connectKind && <ConnectDialog open onOpenChange={(o) => !o && setConnectKind(null)} initialKind={connectKind} />}
    </div>
  )
}
