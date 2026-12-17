import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import { getSupabase } from '@/infrastructure/supabase/client'
import type { PlannerSettingsRow, ProfileRow, ThemePreference } from '@/infrastructure/supabase/database.types'
import { AppError, toAppError, unwrap, unwrapMaybe } from '@/infrastructure/supabase/errors'

export interface ProfileInput {
  full_name: string
  timezone: string
}

export const profileService = {
  async get(userId: string): Promise<ProfileRow> {
    try {
      const row = unwrap(await getSupabase().from('profiles').select('*').eq('id', userId).single())
      if (hasLocalDb()) await getLocalDb().profiles.put(row)
      return row
    } catch (error) {
      const cached = hasLocalDb() ? await getLocalDb().profiles.get(userId) : undefined
      if (cached) return cached
      throw toAppError(error)
    }
  },

  async update(userId: string, input: ProfileInput): Promise<ProfileRow> {
    const row = unwrap(await getSupabase().from('profiles').update(input).eq('id', userId).select('*').single())
    if (hasLocalDb()) await getLocalDb().profiles.put(row)
    return row
  },

  async getSettings(userId: string): Promise<PlannerSettingsRow | null> {
    try {
      const row = unwrapMaybe(await getSupabase().from('planner_settings').select('*').eq('user_id', userId).maybeSingle())
      if (row && hasLocalDb()) await getLocalDb().settings.put(row)
      return row
    } catch (error) {
      const cached = hasLocalDb() ? await getLocalDb().settings.get(userId) : undefined
      if (cached) return cached
      throw toAppError(error)
    }
  },

  async updateSettings(
    userId: string,
    patch: Partial<Pick<PlannerSettingsRow, 'theme' | 'accent' | 'active_workspace_id'>>,
  ): Promise<void> {
    const rows = unwrap(
      await getSupabase().from('planner_settings').update(patch).eq('user_id', userId).select('*'),
    )
    if (rows.length === 0) {
      unwrapMaybe(await getSupabase().from('planner_settings').insert({ user_id: userId, ...patch }))
    } else if (hasLocalDb()) {
      await getLocalDb().settings.put(rows[0])
    }
  },

  async setTheme(userId: string, theme: ThemePreference): Promise<void> {
    await this.updateSettings(userId, { theme })
  },

  async setAccent(userId: string, accent: string): Promise<void> {
    await this.updateSettings(userId, { accent })
  },
}

export function assertTimezone(tz: string): void {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: tz })
  } catch {
    throw new AppError('Fuso horário inválido.')
  }
}
