import { describe, expect, it } from 'vitest'
import { readFunctionError } from '@/infrastructure/supabase/functionErrors'

describe('erros de Edge Functions', () => {
  it('lê status e mensagem quando o servidor respondeu', async () => {
    const error = { context: new Response(JSON.stringify({ error: 'Sem permissão' }), { status: 403 }) }
    expect(await readFunctionError(error)).toEqual({ status: 403, message: 'Sem permissão' })
  })

  it('não quebra quando a requisição nem chegou (função não publicada / CORS / offline)', async () => {
    // FunctionsFetchError: context é o erro do fetch, sem .json()
    expect(await readFunctionError({ context: new TypeError('Load failed') })).toEqual({ status: null, message: null })
    expect(await readFunctionError({})).toEqual({ status: null, message: null })
    expect(await readFunctionError(null)).toEqual({ status: null, message: null })
  })

  it('corpo que não é JSON', async () => {
    expect(await readFunctionError({ context: new Response('Not Found', { status: 404 }) })).toEqual({ status: 404, message: null })
  })
})
