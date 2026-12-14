import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { EmptyState } from '@/components/ui/states'
import { signupSchema, type SignupValues } from '@/schemas/auth'
import { authService } from '@/services/auth/authService'
import { errorMessage } from '@/lib/utils'
import { safeNext } from '../safeNext'

export function SignupPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  const [confirmEmail, setConfirmEmail] = useState<string | null>(null)
  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: '', email: '', password: '', confirmPassword: '' },
  })
  const { errors, isSubmitting } = form.formState

  async function onSubmit(values: SignupValues) {
    setError(null)
    try {
      const result = await authService.signUp(values)
      if (result.status === 'signed-in') navigate(safeNext(params.get('next')), { replace: true })
      else setConfirmEmail(values.email)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  if (confirmEmail) {
    return (
      <EmptyState
        icon={MailCheck}
        title="Confirme seu e-mail"
        description={`Enviamos um link de confirmação para ${confirmEmail}. Abra-o neste dispositivo para concluir o cadastro.`}
        action={
          <Button variant="outline" asChild>
            <Link to="/entrar">Voltar para entrar</Link>
          </Button>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Criar conta</h1>
        <p className="text-sm text-fg-muted">Um workspace pessoal é criado automaticamente para você.</p>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FormField label="Nome" error={errors.fullName?.message}>
          <Input autoComplete="name" {...form.register('fullName')} />
        </FormField>
        <FormField label="E-mail" error={errors.email?.message}>
          <Input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" {...form.register('email')} />
        </FormField>
        <FormField label="Senha" error={errors.password?.message} hint="Mínimo de 8 caracteres, com letras e números.">
          <Input type="password" autoComplete="new-password" {...form.register('password')} />
        </FormField>
        <FormField label="Confirmar senha" error={errors.confirmPassword?.message}>
          <Input type="password" autoComplete="new-password" {...form.register('confirmPassword')} />
        </FormField>
        <Button type="submit" size="lg" loading={isSubmitting}>
          Criar conta
        </Button>
      </form>
      <p className="text-center text-sm text-fg-muted">
        Já tem conta?{' '}
        <Link to="/entrar" className="font-medium text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </div>
  )
}
