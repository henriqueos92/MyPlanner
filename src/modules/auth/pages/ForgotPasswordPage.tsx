import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { forgotPasswordSchema, type ForgotPasswordValues } from '@/schemas/auth'
import { authService } from '@/services/auth/authService'
import { errorMessage } from '@/lib/utils'

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const form = useForm<ForgotPasswordValues>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: '' } })
  const { errors, isSubmitting } = form.formState

  async function onSubmit(values: ForgotPasswordValues) {
    setError(null)
    try {
      await authService.requestPasswordReset(values.email)
      setSent(true)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Recuperar senha</h1>
        <p className="text-sm text-fg-muted">Enviaremos um link para você criar uma nova senha.</p>
      </div>
      {sent ? (
        <Alert tone="success">
          Se existir uma conta com este e-mail, você receberá o link em instantes. Verifique também a caixa de spam.
        </Alert>
      ) : (
        <>
          {error && <Alert tone="error">{error}</Alert>}
          <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
            <FormField label="E-mail" error={errors.email?.message}>
              <Input type="email" autoComplete="email" inputMode="email" autoCapitalize="none" {...form.register('email')} />
            </FormField>
            <Button type="submit" size="lg" loading={isSubmitting}>
              Enviar link
            </Button>
          </form>
        </>
      )}
      <Link to="/entrar" className="text-center text-sm font-medium text-primary hover:underline">
        Voltar para entrar
      </Link>
    </div>
  )
}
