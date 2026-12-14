/** Traduz erros do Supabase/Postgres para mensagens em português. */
const AUTH_MESSAGES: Record<string, string> = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.',
  user_already_exists: 'Já existe uma conta com este e-mail.',
  email_exists: 'Já existe uma conta com este e-mail.',
  weak_password: 'Senha fraca. Use ao menos 8 caracteres, combinando letras e números.',
  over_email_send_rate_limit: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  over_request_rate_limit: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
  same_password: 'A nova senha deve ser diferente da atual.',
  session_not_found: 'Sua sessão expirou. Entre novamente.',
  otp_expired: 'O link expirou. Solicite um novo.',
}

export class AppError extends Error {
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}

interface ErrorLike {
  message?: string
  code?: string
  status?: number
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error
  const e = (error ?? {}) as ErrorLike
  if (e.code && AUTH_MESSAGES[e.code]) return new AppError(AUTH_MESSAGES[e.code], e.code)
  if (e.message === 'Failed to fetch' || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return new AppError('Sem conexão com o servidor. Verifique sua internet.', 'network')
  }
  if (e.code === '42501') return new AppError(e.message || 'Você não tem permissão para esta ação.', e.code)
  return new AppError(e.message || 'Algo deu errado. Tente novamente.', e.code)
}

/** Lança AppError quando a resposta do Supabase contém erro ou não tem dados. */
export function unwrap<R extends { data: unknown; error: unknown }>(result: R): NonNullable<R['data']> {
  if (result.error) throw toAppError(result.error)
  if (result.data === null || result.data === undefined) {
    throw new AppError('Registro não encontrado ou sem permissão.', 'not_found')
  }
  return result.data as NonNullable<R['data']>
}

/** Como `unwrap`, mas aceita resposta vazia (maybeSingle, RPC sem retorno). */
export function unwrapMaybe<R extends { data: unknown; error: unknown }>(result: R): R['data'] {
  if (result.error) throw toAppError(result.error)
  return result.data
}
