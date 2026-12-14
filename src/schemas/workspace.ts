import { z } from 'zod'

export const WORKSPACE_COLORS = [
  { value: '#536B5B', label: 'Forest Sage' },
  { value: '#A3B5A5', label: 'Sage Green' },
  { value: '#D6C5AA', label: 'Muted Beige' },
  { value: '#BBC9D2', label: 'Misty Blue' },
  { value: '#D9C5C0', label: 'Dusty Rose' },
  { value: '#B9C5A6', label: 'Olive Mist' },
  { value: '#C8C1D8', label: 'Lavender' },
  { value: '#E4C6A5', label: 'Soft Terracotta' },
] as const

export const WORKSPACE_ICONS = ['briefcase', 'users', 'home', 'heart', 'book-open', 'star', 'folder', 'target'] as const

export const workspaceSchema = z.object({
  name: z.string().trim().min(1, 'Informe um nome').max(80, 'Use no máximo 80 caracteres'),
  description: z.string().trim().max(500, 'Use no máximo 500 caracteres'),
  type: z.enum(['professional', 'shared']),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Cor inválida'),
  icon: z.enum(WORKSPACE_ICONS),
})

export const inviteSchema = z.object({
  email: z.email('Informe um e-mail válido').trim().max(320),
  role: z.enum(['admin', 'editor', 'viewer']),
})

export const profileSchema = z.object({
  full_name: z.string().trim().min(2, 'Informe seu nome').max(120),
  timezone: z.string().min(1).max(64),
})

export type WorkspaceValues = z.infer<typeof workspaceSchema>
export type InviteValues = z.infer<typeof inviteSchema>
export type ProfileValues = z.infer<typeof profileSchema>
