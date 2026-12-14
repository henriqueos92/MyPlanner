import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { EmptyState, FullPageSpinner } from '@/components/ui/states'
import { resetPasswordSchema, type ResetPasswordValues } from '@/schemas/auth'
import { authService } from '@/services/auth/authService'
import { useAuthStore } from '@/stores/authStore'
import { errorMessage } from '@/lib/utils'

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const status = useAuthStore((s) => s.status)
  const setRecovering = useAuthStore((s) => s.setRecovering)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })
  const { errors, isSubmitting } = form.formState

  if (status === 'loading') return <FullPageSpinner />
  if (status === 'unauthenticated') {
    return (
      <EmptyState
        icon={KeyRound}
        title="Link inválido ou expirado"
        description="Solicite um novo link de recuperação de senha."
        action={
          <Button asChild>
            <Link to="/recuperar-senha">Solicitar novo link</Link>
          </Button>
        }
      />
    )
  }

  async function onSubmit(values: ResetPasswordValues) {
    setError(null)
    try {
      await authService.updatePassword(values.password)
      setRecovering(false)
      navigate('/', { replace: true })
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Nova senha</h1>
        <p className="text-sm text-fg-muted">Escolha uma nova senha para sua conta.</p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FormField label="Nova senha" error={errors.password?.message} hint="Mínimo de 8 caracteres, com letras e números.">
          <Input type="password" autoComplete="new-password" {...form.register('password')} />
        </FormField>
        <FormField label="Confirmar nova senha" error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('confirmPassword')} />
        </FormField>
        <Button type="submit" size="lg" loading={isSubmitting}>
          Salvar nova senha
        </Button>
      </form>
    </div>
  )
}
