import { expect, test } from './fixtures/test.ts'
import { createMockState, installMockBackend, signInMock, type MockState } from './fixtures/mockBackend.ts'

/** Layout de planner: abas de ano/mês à direita e página do dia (backend simulado). */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

let state: MockState
test.beforeEach(async ({ page }) => {
  state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)
})

const live = (s: MockState, table: string) => s.tables[table].filter((r) => !r.deleted_at)

test('abas de ano e mês abrem a agenda no período certo', async ({ page }, info) => {
  test.skip(info.project.name === 'iphone', 'No iPhone as abas laterais não aparecem')
  await page.goto('/')
  const tabs = page.getByRole('navigation', { name: 'Anos e meses' })
  const year = new Date().getFullYear()
  await tabs.getByRole('link', { name: `março de ${year}` }).click()
  await expect(page).toHaveURL(new RegExp(`/agenda\\?visao=month&data=${year}-03-01`))
  await expect(page.getByRole('heading', { name: `Março de ${year}` })).toBeVisible()
  await expect(tabs.getByRole('link', { name: `março de ${year}` })).toHaveAttribute('aria-current', 'page')

  await tabs.getByRole('link', { name: `Ano de ${year + 1}` }).click()
  await expect(page.getByRole('heading', { name: String(year + 1), exact: true })).toBeVisible()
  // As abas de mês passam a apontar para o ano escolhido.
  await tabs.getByRole('link', { name: `julho de ${year + 1}` }).click()
  await expect(page.getByRole('heading', { name: `Julho de ${year + 1}` })).toBeVisible()

  // Visão anual → dia.
  await page.getByRole('radio', { name: 'Ano' }).click()
  await page.getByRole('button', { name: /^15 de julho/ }).click()
  await expect(page.getByRole('heading', { name: new RegExp(`15 de julho de ${year + 1}`) })).toBeVisible()
})

test('página do dia: abre o Diário na data, sem duplicar ao voltar', async ({ page }) => {
  await page.goto('/agenda?visao=day&data=2026-12-24')
  await page.getByRole('button', { name: 'Página do dia' }).click()
  await expect(page).toHaveURL(/\/cadernos\/.+\?pagina=/)
  await expect(page.getByRole('heading', { name: 'Diário' }).first()).toBeVisible()
  await expect.poll(() => live(state, 'notebooks').filter((n) => n.kind === 'journal').length).toBe(1)
  await expect.poll(() => live(state, 'notebook_pages').filter((p) => p.page_date === '2026-12-24').length).toBe(1)

  await page.goto('/agenda?visao=day&data=2026-12-24')
  await page.getByRole('button', { name: 'Página do dia' }).click()
  await expect(page).toHaveURL(/\?pagina=/)
  await page.waitForTimeout(500)
  expect(live(state, 'notebooks').filter((n) => n.kind === 'journal')).toHaveLength(1)
  expect(live(state, 'notebook_pages').filter((p) => p.page_date === '2026-12-24')).toHaveLength(1)
})
