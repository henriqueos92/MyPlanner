import { syncedRepository } from '@/infrastructure/database/repositories/syncedRepository'
import type { CategoryKind, CategoryRow } from '@/infrastructure/supabase/database.types'

export const SUGGESTED_CATEGORIES: { name: string; color: string; kind: CategoryKind }[] = [
  { name: 'Trabalho', color: '#A3B5A5', kind: 'any' },
  { name: 'Pessoal', color: '#D9C5C0', kind: 'any' },
  { name: 'Reuniões', color: '#BBC9D2', kind: 'event' },
  { name: 'Saúde', color: '#B9C5A6', kind: 'any' },
  { name: 'Família', color: '#E4C6A5', kind: 'any' },
  { name: 'Estudos', color: '#C8C1D8', kind: 'any' },
]

export const categoryService = {
  create(workspaceId: string, values: { name: string; color: string; kind: CategoryKind; sort_order?: number }) {
    return syncedRepository.create('category', workspaceId, { ...values, name: values.name.trim() } as never)
  },
  update(id: string, values: Partial<Pick<CategoryRow, 'name' | 'color' | 'kind'>>) {
    return syncedRepository.update('category', id, values as never)
  },
  remove(id: string) {
    return syncedRepository.remove('category', id)
  },
  async createSuggested(workspaceId: string) {
    for (const [i, c] of SUGGESTED_CATEGORIES.entries()) await this.create(workspaceId, { ...c, sort_order: i })
  },
}
