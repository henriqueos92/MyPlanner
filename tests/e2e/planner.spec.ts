import { expect, test, type Page } from './fixtures/test.ts'
import { createMockState, installMockBackend, signInMock, type MockState } from './fixtures/mockBackend.ts'

/**
 * Fluxos da Etapa 3 com backend SIMULADO (tests/e2e/fixtures/mockBackend.ts).
 * Validam interface, persistência local (IndexedDB), outbox e envio ao servidor.
 */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado; desativado no modo Supabase real')

let state: MockState

test.beforeEach(async ({ page }) => {
  state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)
})

async function waitSynced(page: Page) {
  await expect.poll(() => page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    const name = dbs.find((d) => d.name?.startsWith('my-planner-'))?.name
    if (!name) return -1
    return new Promise<number>((resolve) => {
      const req = indexedDB.open(name)
      req.onsuccess = () => {
        const tx = req.result.transaction('outbox', 'readonly')
        const c = tx.objectStore('outbox').count()
        c.onsuccess = () => {
          resolve(c.result)
          req.result.close()
        }
      }
    })
  }), { timeout: 15_000 }).toBe(0)
}

async function nav(page: Page, name: string) {
  const isMobile = (page.viewportSize()?.width ?? 1200) < 768
  if (isMobile && ['Lembretes', 'Projetos', 'Workspaces', 'Configurações'].includes(name)) {
    await page.getByRole('button', { name: 'Mais' }).click()
    await page.getByRole('dialog').getByRole('link', { name }).click()
    return
  }
  await page.getByRole('navigation', { name: 'Principal' }).filter({ visible: true }).getByRole('link', { name }).click()
}

test('dashboard mostra saudação e estados vazios orientados', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toContainText('Ana')
  await expect(page.getByText('Nenhum compromisso restante para hoje.')).toBeVisible()
  await expect(page.getByText('Nenhuma tarefa pendente.')).toBeVisible()
})

test('cria evento na agenda, sincroniza e persiste após recarregar', async ({ page }) => {
  await page.goto('/agenda')
  await page.getByRole('radio', { name: 'Lista' }).click()
  await page.getByRole('button', { name: 'Novo evento' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Título').fill('Consulta médica')
  await dialog.getByLabel('Local').fill('Clínica Central')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: /Consulta médica/ })).toBeVisible()

  await waitSynced(page)
  expect(state.tables.planner_events).toHaveLength(1)
  expect(state.tables.planner_events[0]).toMatchObject({ title: 'Consulta médica', location: 'Clínica Central' })

  await page.reload()
  await expect(page.getByRole('button', { name: /Consulta médica/ })).toBeVisible()
  await page.getByRole('button', { name: /Consulta médica/ }).click()
  await expect(page.getByRole('dialog')).toContainText('My Planner · Pessoal')
})

test('evento recorrente aparece em várias semanas e exclui só uma ocorrência', async ({ page }) => {
  await page.goto('/agenda')
  await page.getByRole('radio', { name: 'Lista' }).click()
  await page.getByRole('button', { name: 'Novo evento' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Título').fill('Academia')
  await dialog.getByLabel('Repetir').selectOption('daily')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: /Academia/ })).toHaveCount(30)

  await page.getByRole('button', { name: /Academia/ }).nth(1).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click()
  await page.getByRole('button', { name: 'Somente este evento' }).click()
  await expect(page.getByRole('button', { name: /Academia/ })).toHaveCount(29)
  await waitSynced(page)
  expect((state.tables.planner_events[0].recurrence_exdates as string[]).length).toBe(1)
})

test('tarefas: criação rápida, conclusão e filtros', async ({ page }) => {
  await page.goto('/tarefas')
  await page.getByLabel('Título da nova tarefa').fill('Entregar relatório')
  await page.getByLabel('Título da nova tarefa').press('Enter')
  await expect(page.getByRole('button', { name: /^Entregar relatório/ })).toBeVisible()
  await page.getByLabel('Concluir Entregar relatório').click()
  await expect(page.getByText('Nenhuma tarefa com estes filtros')).toBeVisible()
  await page.getByLabel('Status').selectOption('done')
  await expect(page.getByRole('button', { name: /^Entregar relatório/ })).toBeVisible()
  await waitSynced(page)
  expect(state.tables.planner_tasks[0]).toMatchObject({ title: 'Entregar relatório', status: 'done' })
})

test('lembrete criado aparece em próximos', async ({ page }) => {
  await page.goto('/')
  await nav(page, 'Lembretes')
  await page.getByRole('button', { name: 'Novo lembrete' }).click()
  await page.getByRole('dialog').getByLabel('Lembrar de').fill('Renovar documento')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: /^Renovar documento/ })).toBeVisible()
  await waitSynced(page)
  expect(state.tables.reminders).toHaveLength(1)
})

test('offline: salva localmente, mostra pendência e envia ao reconectar', async ({ page, context }) => {
  await page.goto('/tarefas')
  await expect(page.getByLabel('Título da nova tarefa')).toBeVisible()
  state.offline = true
  await context.setOffline(true)
  await page.getByLabel('Título da nova tarefa').fill('Criada sem internet')
  await page.getByLabel('Título da nova tarefa').press('Enter')
  await expect(page.getByRole('button', { name: /^Criada sem internet/ })).toBeVisible()
  await expect(page.getByLabel('Aguardando sincronização').first()).toBeVisible()
  await expect(page.getByText(/Você está offline/)).toBeVisible()
  expect(state.tables.planner_tasks).toHaveLength(0)

  state.offline = false
  await context.setOffline(false)
  await waitSynced(page)
  expect(state.tables.planner_tasks[0]).toMatchObject({ title: 'Criada sem internet' })
})
