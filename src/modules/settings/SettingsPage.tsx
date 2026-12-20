import { zodResolver } from '@hookform/resolvers/zod'
import { Check, Monitor, Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/states'
import type { ThemePreference } from '@/infrastructure/supabase/database.types'
import { signOut } from '@/modules/auth/session'
import { profileSchema, type ProfileValues } from '@/schemas/workspace'
import { authService } from '@/services/auth/authService'
import { assertTimezone, profileService } from '@/services/profile/profileService'
import { useAuthStore } from '@/stores/authStore'
import { Switch } from '@/components/ui/switch'
import { ACCENTS, type Accent, coverUrl, useThemeStore } from '@/stores/themeStore'
import { cn, errorMessage } from '@/lib/utils'
import { SyncIssues } from './SyncIssues'
import { SyncPanel } from './SyncPanel'
import { downloadExport } from '@/services/settings/exportService'
import { requestSync } from '@/infrastructure/sync/runtime'

const THEMES: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
  { value: 'system', label: 'Sistema', icon: Monitor },
]

function timezones(): string[] {
  const supported = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
  return supported ? supported('timeZone') : ['America/Sao_Paulo', 'UTC']
}

export function SettingsPage() {
  const navigate = useNavigate()
  const userId = useAuthStore((s) => s.user!.id)
  const email = useAuthStore((s) => s.user!.email)
  const { preference, setPreference, accent, setAccent, showCover, setShowCover } = useThemeStore()
  const [loaded, setLoaded] = useState(false)
  const [confirm, setConfirm] = useState<'wipe' | 'delete' | null>(null)

  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: { full_name: '', timezone: 'America/Sao_Paulo' } })
  const { errors, isSubmitting, isDirty } = form.formState

  useEffect(() => {
    profileService
      .get(userId)
      .then((p) => form.reset({ full_name: p.full_name, timezone: p.timezone }))
      .catch((e) => toast.error(errorMessage(e)))
      .finally(() => setLoaded(true))
  }, [userId, form])

  async function saveProfile(values: ProfileValues) {
    try {
      assertTimezone(values.timezone)
      const p = await profileService.update(userId, values)
      form.reset({ full_name: p.full_name, timezone: p.timezone })
      toast.success('Perfil atualizado.')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  function changeAccent(value: Accent) {
    setAccent(value)
    profileService.setAccent(userId, value).catch(() => toast.message('Tema salvo neste dispositivo. Será sincronizado quando houver conexão.'))
  }

  function changeTheme(theme: ThemePreference) {
    setPreference(theme)
    profileService.setTheme(userId, theme).catch(() => toast.message('Tema salvo neste dispositivo. Será sincronizado quando houver conexão.'))
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Configurações" />
      <SyncIssues />

      <Card>
        <CardHeader>
          <CardTitle>Perfil</CardTitle>
          <CardDescription>{email}</CardDescription>
        </CardHeader>
        <CardContent>
          {!loaded ? (
            <Skeleton className="h-32" />
          ) : (
            <form className="flex flex-col gap-4 md:max-w-md" onSubmit={form.handleSubmit(saveProfile)} noValidate>
              <FormField label="Nome" error={errors.full_name?.message}>
                <Input autoComplete="name" {...form.register('full_name')} />
              </FormField>
              <FormField label="Fuso horário" error={errors.timezone?.message}>
                <NativeSelect {...form.register('timezone')}>
                  {timezones().map((tz) => (
                    <option key={tz} value={tz}>
                      {tz.replaceAll('_', ' ')}
                    </option>
                  ))}
                </NativeSelect>
              </FormField>
              <Button type="submit" className="w-fit" loading={isSubmitting} disabled={!isDirty}>
                Salvar perfil
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Contas conectadas</CardTitle>
            <CardDescription>Outlook pessoal e corporativo: calendários, cores e permissões.</CardDescription>
          </div>
          <Button asChild variant="outline">
            <Link to="/configuracoes/contas">Gerenciar</Link>
          </Button>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Aparência</CardTitle>
          <CardDescription>Claro ou escuro, e o tema da sua agenda</CardDescription>
        </CardHeader>
        <CardContent>
          <div role="radiogroup" aria-label="Tema" className="grid grid-cols-3 gap-2 md:max-w-md">
            {THEMES.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={preference === value}
                onClick={() => changeTheme(value)}
                className={cn(
                  'flex min-h-20 flex-col items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium transition-colors hover:bg-surface-secondary',
                  preference === value && 'border-primary bg-primary-soft/20',
                )}
              >
                <Icon className="size-5 text-primary" aria-hidden />
                {label}
              </button>
            ))}
          </div>
          <h3 className="mb-1 mt-6 text-sm font-medium" id="accent-label">
            Tema
          </h3>
          <p className="mb-3 text-xs text-fg-muted">Muda a capa da agenda e as cores do planner.</p>
          <div role="radiogroup" aria-labelledby="accent-label" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {ACCENTS.map((a) => {
              const selected = accent === a.value
              return (
                <button
                  key={a.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => changeAccent(a.value)}
                  className={cn(
                    'group flex flex-col gap-2 rounded-lg border-2 border-transparent p-1.5 text-left transition-colors hover:bg-surface-secondary',
                    selected && 'border-primary bg-primary-soft/20',
                  )}
                >
                  <span className="relative block aspect-[3/4] overflow-hidden rounded-md shadow-soft">
                    <img src={coverUrl(a.value, true)} alt="" loading="lazy" className="size-full object-cover" />
                    {selected && (
                      <span className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-primary text-primary-foreground shadow-soft">
                        <Check className="size-4" aria-hidden />
                      </span>
                    )}
                  </span>
                  <span className="px-1">
                    <span className="block text-sm font-medium">{a.label}</span>
                    <span className="block text-xs text-fg-muted">{a.description}</span>
                  </span>
                </button>
              )
            })}
          </div>
          <label className="mt-5 flex items-start justify-between gap-4 rounded-md bg-surface-secondary p-3 text-sm md:max-w-xl">
            <span>
              <span className="block font-medium">Mostrar a capa ao abrir</span>
              <span className="block text-xs text-fg-muted">Ao abrir o app, a capa do tema aparece; toque nela para abrir o planner.</span>
            </span>
            <Switch checked={showCover} onCheckedChange={setShowCover} aria-label="Mostrar a capa ao abrir" />
          </label>
        </CardContent>
      </Card>

      <SyncPanel onWipe={() => setConfirm('wipe')} />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Exportar meus dados</CardTitle>
            <CardDescription>
              Baixe um arquivo JSON com seus workspaces, agenda, tarefas, lembretes, cadernos e escrita à mão. Tokens de
              acesso nunca são incluídos.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            onClick={() =>
              void requestSync()
                .catch(() => undefined)
                .then(() => downloadExport())
                .then(() => toast.success('Exportação gerada.'))
                .catch((e) => toast.error(errorMessage(e)))
            }
          >
            Exportar
          </Button>
        </CardHeader>
      </Card>

      <Card className="border-danger/40">
        <CardHeader>
          <CardTitle>Excluir conta</CardTitle>
          <CardDescription>
            Remove sua conta e seus dados pessoais. Se você for proprietário de workspaces com outros membros, transfira a
            propriedade antes.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="danger" onClick={() => setConfirm('delete')}>
            Excluir minha conta
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirm === 'wipe'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Apagar dados deste dispositivo?"
        description="Você sairá da conta e os dados salvos neste dispositivo serão removidos, incluindo alterações ainda não sincronizadas. Os dados no servidor não são afetados."
        confirmLabel="Sair e apagar"
        destructive
        onConfirm={async () => {
          await signOut({ wipeDevice: true })
          navigate('/entrar', { replace: true })
        }}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => !o && setConfirm(null)}
        title="Excluir sua conta definitivamente?"
        description="Seu perfil, workspace pessoal e preferências serão apagados. Esta ação não pode ser desfeita."
        confirmLabel="Excluir conta"
        destructive
        onConfirm={async () => {
          await authService.deleteAccount()
          await signOut({ wipeDevice: true })
          navigate('/entrar', { replace: true })
        }}
      />
    </div>
  )
}
