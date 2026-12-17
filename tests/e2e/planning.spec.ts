import { expect, test } from '@playwright/test'
import { createMockState, installMockBackend, signInMock, type MockState } from './fixtures/mockBackend.ts'

/** Fase 7 com backend SIMULADO: projetos, metas, hábitos e cor principal. */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

let state: MockState
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)
})

const live = (s: MockState, table: string) => s.tables[table].filter((r) => !r.deleted_at)

test('projeto com tarefas: progresso acompanha as tarefas concluídas', async ({ page }) => {
  await page.goto('/projetos')
  await page.getByRole('button', { name: 'Novo projeto' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome').fill('Mudança')
  await dialog.getByLabel('Prazo').fill('2027-03-31')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: 'Mudança' })).toBeVisible()
  await expect.poll(() => live(state, 'planner_projects').length).toBe(1)
  const projectId = live(state, 'planner_projects')[0].id

  // "Ver tarefas" abre a lista filtrada; tarefas criadas ali entram no projeto.
  await page.getByRole('link', { name: 'Ver tarefas' }).click()
  await expect(page).toHaveURL(/\/tarefas\?projeto=/)
  await expect(page.getByRole('combobox', { name: 'Projeto', exact: true })).toHaveValue(projectId as string)
  for (const t of ['Caixas', 'Transportadora']) {
    await page.getByLabel('Título da nova tarefa').fill(t)
    await page.getByLabel('Título da nova tarefa').press('Enter')
    await expect(page.getByRole('button', { name: new RegExp(`^${t}`) })).toBeVisible()
  }
  await expect.poll(() => live(state, 'planner_tasks').filter((t) => t.project_id === projectId).length).toBe(2)
  await page.getByRole('checkbox', { name: /Caixas/ }).click()

  await page.goto('/projetos')
  await expect(page.getByText('1 de 2 tarefas')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Progresso do projeto Mudança' })).toHaveAttribute('aria-valuenow', '50')
})

test('meta: avança pelo botão e fica concluída ao atingir o alvo', async ({ page }) => {
  await page.goto('/projetos?aba=metas')
  await page.getByRole('button', { name: 'Nova meta' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Meta', { exact: true }).fill('Ler livros')
  await dialog.getByLabel('Atual').fill('10')
  await dialog.getByLabel('Alvo', { exact: true }).fill('12')
  await dialog.getByLabel('Unidade').fill('livros')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('progressbar', { name: 'Progresso da meta Ler livros' })).toHaveAttribute('aria-valuenow', '83')

  await page.getByRole('button', { name: 'Avançar progresso de Ler livros' }).click()
  await page.getByRole('button', { name: 'Avançar progresso de Ler livros' }).click()
  await expect(page.getByText('Concluída')).toBeVisible()
  await expect.poll(() => live(state, 'planner_goals')[0]?.current_value).toBe(12)

  // Alvo igual ao início não é aceito.
  await page.getByRole('button', { name: 'Nova meta' }).first().click()
  await dialog.getByLabel('Meta', { exact: true }).fill('Inválida')
  await dialog.getByLabel('Alvo', { exact: true }).fill('0')
  await expect(dialog.getByRole('alert')).toHaveText('O alvo precisa ser diferente do valor inicial')
  await expect(dialog.getByRole('button', { name: 'Salvar' })).toBeDisabled()
})

test('hábito: marcar e desmarcar o dia reaproveita o mesmo registro', async ({ page }) => {
  await page.goto('/projetos?aba=habitos')
  await page.getByRole('button', { name: 'Novo hábito' }).first().click()
  await page.getByRole('dialog').getByLabel('Hábito').fill('Caminhar')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  const today = page.getByRole('button', { name: /^Caminhar, / }).last()
  await today.click()
  await expect(today).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('1 dia', { exact: true })).toBeVisible()
  await expect.poll(() => live(state, 'habit_logs').length).toBe(1)

  await today.click()
  await expect(today).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => live(state, 'habit_logs').length).toBe(0)
  await today.click()
  await expect.poll(() => live(state, 'habit_logs').length).toBe(1)
  expect(state.tables.habit_logs).toHaveLength(1) // restaurado, não duplicado

  // Arquivar tira da lista ativa e pode ser revertido.
  await page.getByRole('button', { name: 'Ações do hábito Caminhar' }).click()
  await page.getByRole('menuitem', { name: 'Arquivar' }).click()
  await expect(page.getByText('Nenhum hábito ativo')).toBeVisible()
  await page.getByRole('button', { name: 'Mostrar arquivados (1)' }).click()
  await expect(page.getByRole('heading', { name: 'Caminhar' })).toBeVisible()
})

test('cor principal é aplicada, salva e mantida ao recarregar', async ({ page }) => {
  await page.goto('/configuracoes')
  await page.getByRole('radio', { name: 'Lavanda' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'lavender')
  await expect.poll(() => state.tables.planner_settings[0].accent).toBe('lavender')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'lavender')
  await expect(page.getByRole('radio', { name: 'Lavanda' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('radio', { name: 'Sálvia' }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-accent', /./)
})
