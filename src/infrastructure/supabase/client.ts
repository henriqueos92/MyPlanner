import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { envResult } from '@/lib/env'
import type { Database } from './database.types'

export type AppSupabaseClient = SupabaseClient<Database>

let client: AppSupabaseClient | null = null

/**
 * Cliente Supabase único da aplicação.
 * Usa apenas a chave publicável (anon). Nunca use service_role no frontend.
 * Componentes visuais NÃO devem importar este módulo: use services/repositories.
 */
export function getSupabase(): AppSupabaseClient {
  if (!envResult.ok) {
    throw new Error(`Configuração ausente: ${envResult.issues.join('; ')}`)
  }
  if (!client) {
    client = createClient<Database>(envResult.env.VITE_SUPABASE_URL, envResult.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
        storageKey: 'my-planner-auth',
      },
    })
  }
  return client
}
