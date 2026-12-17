/**
 * Interpreta erros de `supabase.functions.invoke` com segurança.
 * - FunctionsHttpError: `context` é a Response (status + corpo JSON com a mensagem).
 * - FunctionsFetchError / FunctionsRelayError: `context` NÃO é uma Response (ex.: a função não está
 *   publicada e o navegador bloqueia por CORS, ou não há conexão).
 */
export interface FunctionFailure {
  /** Status HTTP quando o servidor respondeu; null quando a requisição nem chegou. */
  status: number | null
  /** Mensagem enviada pela função (`error` ou `message`), se houver. */
  message: string | null
}

function isResponse(v: unknown): v is Response {
  return !!v && typeof (v as Response).json === 'function' && typeof (v as Response).status === 'number'
}

export async function readFunctionError(error: unknown): Promise<FunctionFailure> {
  const ctx = (error as { context?: unknown } | null)?.context
  if (!isResponse(ctx)) return { status: null, message: null }
  const body = (await ctx
    .clone()
    .json()
    .catch(() => null)) as { error?: string; message?: string } | null
  return { status: ctx.status, message: body?.error ?? body?.message ?? null }
}
