import { expect, test } from './fixtures/test.ts'
import { createMockState, installMockBackend, signInMock, type MockState } from './fixtures/mockBackend.ts'

/** Relatórios com backend SIMULADO: números saem dos dados locais. */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

let state: MockState
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)
})

test('tarefas concluídas e hábitos aparecem no relatório da semana', async ({ page }, info) => {
  await page.goto('/tarefas')
  for (const t of ['Relatório A', 'Relatório B']) {
    await page.getByLabel('Título da nova tarefa').fill(t)
    await page.getByLabel('Título da nova tarefa').press('Enter')
    await expect(page.getByRole('button', { name: new RegExp(`^${t}`) })).toBeVisible()
  }
  await page.getByLabel('Concluir Relatório A').click()
  await expect.poll(() => state.tables.planner_tasks.find((t) => t.title === 'Relatório A')?.status).toBe('done')

  await page.goto('/projetos?aba=habitos')
  await page.getByRole('button', { name: 'Novo hábito' }).first().click()
  await page.getByRole('dialog').getByLabel('Hábito').fill('Ler')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await page.getByRole('button', { name: /^Ler, / }).last().click()
  await expect.poll(() => state.tables.habit_logs.length).toBe(1)

  await page.goto('/relatorios')
  const summary = page.getByRole('region', { name: 'Resumo' })
  await expect(summary.getByText('Tarefas concluídas').locator('..')).toContainText('1')
  await expect(summary).toContainText('2 criadas no período')
  await expect(summary.getByText('Hábitos cumpridos').locator('..')).toContainText('100%')
  await expect(page.getByRole('list', { name: 'Tarefas concluídas por projeto' })).toContainText('Sem projeto')

  // Tabela acessível com os mesmos números.
  await page.getByRole('button', { name: 'Ver tabela' }).first().click()
  await expect(page.getByRole('table').first()).toContainText('Tarefas concluídas')

  // Navegar para o período anterior zera os números da semana.
  await page.getByRole('button', { name: 'Período anterior' }).click()
  await expect(summary.getByText('Tarefas concluídas').locator('..')).toContainText('0')
  await expect(page.getByRole('button', { name: 'Atual' })).toBeVisible()
  await page.getByRole('button', { name: 'Atual' }).click()
  await expect(summary.getByText('Tarefas concluídas').locator('..')).toContainText('1')
  await page.getByRole('radio', { name: 'Ano' }).click()
  await expect(page.getByRole('heading', { level: 2, name: String(new Date().getFullYear()) })).toBeVisible()
  await expect(summary.getByText('Tarefas concluídas').locator('..')).toContainText('1')
  if (process.env.SCREENSHOTS === '1') await page.screenshot({ path: `test-results/relatorios-${info.project.name}.png`, fullPage: true })
})
