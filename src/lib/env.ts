import { z } from 'zod'

const envSchema = z.object({
  VITE_SUPABASE_URL: z.url('VITE_SUPABASE_URL deve ser uma URL válida'),
  VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(20, 'VITE_SUPABASE_PUBLISHABLE_KEY ausente'),
  VITE_APP_URL: z.url().optional(),
})

export type AppEnv = z.infer<typeof envSchema>

export type EnvResult = { ok: true; env: AppEnv } | { ok: false; issues: string[] }

export function parseEnv(source: Record<string, unknown>): EnvResult {
  const parsed = envSchema.safeParse(source)
  if (parsed.success) return { ok: true, env: parsed.data }
  return { ok: false, issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }
}

export const envResult = parseEnv(import.meta.env)

export function appUrl(): string {
  return (envResult.ok && envResult.env.VITE_APP_URL) || window.location.origin
}
