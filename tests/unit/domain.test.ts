import { describe, expect, it } from 'vitest'
import { contrastRatio, readableTextOn } from '@/lib/color'
import { parseEnv } from '@/lib/env'
import { initials } from '@/lib/utils'
import { greeting } from '@/modules/dashboard/greeting'
import { safeNext } from '@/modules/auth/safeNext'
import { loginSchema, signupSchema } from '@/schemas/auth'
import { inviteSchema, workspaceSchema } from '@/schemas/workspace'
import { permissions } from '@/services/workspace/permissions'
import { mergeWithRole } from '@/services/workspace/workspaceRepository'
import { resolveTheme } from '@/stores/themeStore'
import type { WorkspaceMemberRow, WorkspaceRow } from '@/infrastructure/supabase/database.types'

describe('tokens de cor (WCAG AA)', () => {
  const light = { bg: '#F7F6F2', surface: '#FFFFFF', text: '#343A35', muted: '#5E605A', primary: '#536B5B' }
  const dark = { bg: '#222923', surface: '#2B342D', text: '#E8E9E2', muted: '#ADB5AB', primary: '#A3B5A5' }

  it.each([
    ['texto claro/fundo', light.text, light.bg],
    ['texto secundário claro/fundo', light.muted, light.bg],
    ['texto secundário claro/surface', light.muted, light.surface],
    ['texto secundário claro/superfície bege', light.muted, '#EAE7DF'],
    ['botão primário claro', '#FFFFFF', light.primary],
    ['texto escuro/fundo', dark.text, dark.bg],
    ['texto secundário escuro/surface', dark.muted, dark.surface],
    ['botão primário escuro', '#1C221D', dark.primary],
  ])('%s ≥ 4.5:1', (_n, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5)
  })

  it('escolhe texto legível sobre cores de workspace', () => {
    expect(readableTextOn('#536B5B')).toBe('#FFFFFF')
    expect(readableTextOn('#D6C5AA')).toBe('#343A35')
  })
})

describe('permissões (espelho das regras do banco)', () => {
  it('papéis atribuíveis nunca excedem o próprio papel', () => {
    expect(permissions.assignableRoles('owner')).toEqual(['admin', 'editor', 'viewer'])
    expect(permissions.assignableRoles('admin')).toEqual(['admin', 'editor', 'viewer'])
    expect(permissions.assignableRoles('editor')).toEqual(['editor', 'viewer'])
  })

  it('owner nunca é gerenciável; ninguém gerencia a si mesmo', () => {
    expect(permissions.canManageMember('admin', 'owner', false)).toBe(false)
    expect(permissions.canManageMember('owner', 'admin', true)).toBe(false)
    expect(permissions.canManageMember('admin', 'editor', false)).toBe(true)
    expect(permissions.canManageMember('editor', 'viewer', false)).toBe(false)
  })

  it('viewer não edita conteúdo', () => {
    expect(permissions.canEditContent('viewer')).toBe(false)
    expect(permissions.canEditContent('editor')).toBe(true)
  })
})

describe('schemas', () => {
  it('cadastro exige senha forte e confirmação', () => {
    const base = { fullName: 'Ana', email: 'ana@x.com', password: 'abc12345', confirmPassword: 'abc12345' }
    expect(signupSchema.safeParse(base).success).toBe(true)
    expect(signupSchema.safeParse({ ...base, password: 'abcdefgh', confirmPassword: 'abcdefgh' }).success).toBe(false)
    expect(signupSchema.safeParse({ ...base, confirmPassword: 'outra123' }).success).toBe(false)
  })

  it('login valida e-mail', () => {
    expect(loginSchema.safeParse({ email: 'nao-e-email', password: 'x' }).success).toBe(false)
  })

  it('workspace pessoal não pode ser criado pelo formulário', () => {
    const v = { name: 'X', description: '', type: 'personal', color: '#536B5B', icon: 'briefcase' }
    expect(workspaceSchema.safeParse(v).success).toBe(false)
  })

  it('convite nunca atribui owner', () => {
    expect(inviteSchema.safeParse({ email: 'a@b.com', role: 'owner' }).success).toBe(false)
  })
})

describe('utilitários', () => {
  it('safeNext impede open redirect', () => {
    expect(safeNext('/workspaces')).toBe('/workspaces')
    expect(safeNext('//evil.com')).toBe('/')
    expect(safeNext('https://evil.com')).toBe('/')
    expect(safeNext('/\\evil.com')).toBe('/')
    expect(safeNext(null)).toBe('/')
  })

  it('parseEnv aponta variáveis ausentes', () => {
    const r = parseEnv({})
    expect(r.ok).toBe(false)
    expect(parseEnv({ VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_0123456789abcdef' }).ok).toBe(true)
  })

  it('resolveTheme respeita o sistema', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('saudação por horário e iniciais', () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe('Bom dia')
    expect(greeting(new Date(2026, 0, 1, 15))).toBe('Boa tarde')
    expect(greeting(new Date(2026, 0, 1, 21))).toBe('Boa noite')
    expect(initials('Ana Maria Souza')).toBe('AS')
  })

  it('mergeWithRole ignora excluídos e coloca o pessoal primeiro', () => {
    const ws = (id: string, name: string, type: WorkspaceRow['type'], deleted_at: string | null = null) =>
      ({ id, name, type, deleted_at }) as WorkspaceRow
    const m = (workspace_id: string, role: WorkspaceMemberRow['role']) => ({ workspace_id, role }) as WorkspaceMemberRow
    const result = mergeWithRole(
      [ws('b', 'Zeta', 'shared'), ws('a', 'Pessoal', 'personal'), ws('c', 'Alfa', 'professional', '2026-01-01')],
      [m('a', 'owner'), m('b', 'viewer'), m('c', 'owner')],
    )
    expect(result.map((w) => [w.id, w.role])).toEqual([
      ['a', 'owner'],
      ['b', 'viewer'],
    ])
  })
})

describe('blocos de evento da grade (contraste garantido)', async () => {
  const { blend } = await import('@/lib/color')
  const palette = ['#D6C5AA', '#A3B5A5', '#BBC9D2', '#D9C5C0', '#B9C5A6', '#C8C1D8', '#E4C6A5', '#536B5B', '#D7CBAF']
  it.each(palette)('cor %s legível no tema claro e escuro', (c) => {
    for (const bg of [blend(c, '#FFFFFF', 0.6), blend(c, '#2B342D', 0.28)]) {
      expect(contrastRatio(readableTextOn(bg), bg)).toBeGreaterThanOrEqual(4.5)
    }
  })
})
