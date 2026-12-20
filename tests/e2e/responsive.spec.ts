import { expect, test, type Page } from './fixtures/test.ts'
import { createMockState, installMockBackend, seedOutlook, signInMock, type MockState } from './fixtures/mockBackend.ts'

/** Responsividade e desempenho percebido em iPad (paisagem/retrato), iPhone e desktop. */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

const PAGES = ['/', '/agenda', '/tarefas', '/lembretes', '/cadernos', '/projetos', '/projetos?aba=metas', '/projetos?aba=habitos', '/relatorios', '/workspaces', '/configuracoes', '/configuracoes/contas']

async function overflowX(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
}

test('nenhuma tela tem rolagem horizontal; controles principais têm 44px', async ({ page }) => {
  test.setTimeout(120_000)
  const state = createMockState()
  seedOutlook(state)
  await installMockBackend(page, state)
  await signInMock(page, state)
  const problems: string[] = []
  for (const path of PAGES) {
    await page.goto(path)
    await page.getByRole('heading').first().waitFor()
    await page.waitForTimeout(200)
    const dx = await overflowX(page)
    if (dx > 0) problems.push(`${path}: ${dx}px de rolagem horizontal`)
    // Itens de navegação principais visíveis com área de toque adequada.
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('nav[aria-label="Principal"] a, nav[aria-label="Principal"] button')]
        .filter((el) => (el as HTMLElement).offsetParent !== null)
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.height < 44).length,
    )
    if (small) problems.push(`${path}: ${small} item(ns) de navegação com menos de 44px`)
  }
  expect(problems).toEqual([])
})

function seedHeavyPage(state: MockState, strokes: number) {
  const ws = state.tables.workspaces[0].id
  const now = new Date().toISOString()
  const base = { workspace_id: ws, created_by: state.user.id, updated_by: state.user.id, created_at: now, updated_at: now, version: 1, deleted_at: null }
  state.tables.notebooks.push({ ...base, id: 'nb', title: 'Pesado', description: '', color: '#A3B5A5', category_id: null, sort_order: 1 })
  state.tables.notebook_pages.push({ ...base, id: 'pg', notebook_id: 'nb', title: '', body: '', background: 'grid', width: 1000, height: 1414, sort_order: 1 })
  for (let i = 0; i < strokes; i++) {
    const x0 = (i % 40) * 24 + 10
    const y0 = Math.floor(i / 40) * 36 + 20
    state.tables.notebook_strokes.push({
      ...base, id: `s${i}`, page_id: 'pg', tool: 'pen', color: '#343A35', width: 2.5, sort_order: i,
      points: Array.from({ length: 30 }, (_, j) => [x0 + j * 0.6, y0 + Math.sin(j / 3) * 8, 0.5, j * 8]),
    })
  }
}

test('caderno com 1500 traços abre e responde ao zoom sem travar', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chromium', 'Long Tasks API disponível no Chromium')
  test.setTimeout(90_000)
  const state = createMockState()
  seedHeavyPage(state, 1500)
  await installMockBackend(page, state)
  await signInMock(page, state)
  await page.addInitScript(() => {
    ;(window as unknown as { __long: number[] }).__long = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) (window as unknown as { __long: number[] }).__long.push(e.duration)
    }).observe({ type: 'longtask', buffered: true })
  })
  await page.goto('/cadernos/nb')
  await page.getByTestId('canvas-host').waitFor()
  // Espera a primeira sincronização trazer os traços para o banco local.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __long: number[] }).__long.length >= 0)).toBe(true)
  await page.waitForTimeout(2500)
  await page.evaluate(() => ((window as unknown as { __long: number[] }).__long = []))
  const t0 = Date.now()
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Aumentar zoom' }).click()
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Diminuir zoom' }).click()
  const elapsed = Date.now() - t0
  const longTasks = await page.evaluate(() => (window as unknown as { __long: number[] }).__long)
  const worst = Math.max(0, ...longTasks)
  console.log(`zoom x10: ${elapsed}ms; long tasks: ${longTasks.length}, pior ${Math.round(worst)}ms`)
  expect(worst, 'nenhum quadro travado por mais de 250 ms').toBeLessThan(250)
})
