import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { loginSchema, type LoginValues } from '@/schemas/auth'
import { authService } from '@/services/auth/authService'
import { errorMessage } from '@/lib/utils'
import { safeNext } from '../safeNext'

export function LoginPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<LoginValues>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })
  const { errors, isSubmitting } = form.formState

  async function onSubmit(values: LoginValues) {
    setError(null)
    try {
      await authService.signIn(values.email, values.password)
      navigate(safeNext(params.get('next')), { replace: true })
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Entrar</h1>
        <p className="text-sm text-fg-muted">Bem-vindo de volta ao seu planner.</p>
      </div>
      {params.get('senha') === 'redefinida' && <Alert tone="success">Senha redefinida. Entre com a nova senha.</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
        <FormField label="E-mail" error={errors.email?.message}>
          <Input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" {...form.register('email')} />
        </FormField>
        <FormField label="Senha" error={errors.password?.message}>
          <Input type="password" autoComplete="current-password" {...form.register('password')} />
        </FormField>
        <div className="-mt-1 flex justify-end">
          <Link to="/recuperar-senha" className="text-sm font-medium text-primary hover:underline">
            Esqueci minha senha
          </Link>
        </div>
        <Button type="submit" size="lg" loading={isSubmitting}>
          Entrar
        </Button>
      </form>
      <p className="text-center text-sm text-fg-muted">
        Ainda não tem conta?{' '}
        <Link
          to={`/cadastro${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`}
          className="font-medium text-primary hover:underline"
        >
          Criar conta
        </Link>
      </p>
    </div>
  )
}
