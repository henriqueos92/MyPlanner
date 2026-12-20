import { expect, test, type Browser, type BrowserContext, type Page, type TestInfo } from '@playwright/test'
import { createMockState, installMockBackend, signInMock, type MockState } from './fixtures/mockBackend.ts'

/**
 * Etapa 6: dois dispositivos do mesmo usuário compartilhando o backend SIMULADO.
 * Cobre propagação de alterações, conflito com escolha do usuário, tombstones e exportação.
 */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')
test.describe.configure({ mode: 'serial' })

interface Device {
  context: BrowserContext
  page: Page
  offline: boolean
}

async function device(browser: Browser, info: TestInfo, state: MockState): Promise<Device> {
  const { baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId, serviceWorkers } = info.project.use
  const context = await browser.newContext({ baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale, timezoneId, serviceWorkers })
  await context.addInitScript(() => sessionStorage.setItem('my-planner-cover-opened', '1'))
  const page = await context.newPage()
  const d: Device = { context, page, offline: false }
  await installMockBackend(page, state, { isOffline: () => d.offline })
  await signInMock(page, state)
  return d
}

async function setOffline(d: Device, offline: boolean) {
  d.offline = offline
  await d.context.setOffline(offline)
}

async function outboxCount(page: Page) {
  return page.evaluate(async () => {
    const dbs = await indexedDB.databases()
    const name = dbs.find((x) => x.name?.startsWith('my-planner-'))?.name
    if (!name) return -1
    return new Promise<number>((resolve) => {
      const req = indexedDB.open(name)
      req.onsuccess = () => {
        const c = req.result.transaction('outbox', 'readonly').objectStore('outbox').count()
        c.onsuccess = () => {
          resolve(c.result)
          req.result.close()
        }
      }
    })
  })
}

/** Abre Configurações e força a sincronização (como o usuário faria). */
async function syncNow(page: Page) {
  await page.goto('/configuracoes')
  await page.getByRole('button', { name: 'Sincronizar agora' }).click()
  await expect.poll(() => outboxCount(page)).toBe(0)
}

function seedTask(state: MockState, title: string) {
  const now = new Date().toISOString()
  const ws = state.tables.workspaces[0].id
  const row = {
    id: crypto.randomUUID(), workspace_id: ws, title, description: '', status: 'todo', priority: 'medium', start_date: null,
    due_date: null, due_time: null, category_id: null, assignee_id: null, event_id: null, completed_at: null, sort_order: 0,
    created_by: state.user.id, updated_by: state.user.id, created_at: now, updated_at: now, version: 1, deleted_at: null,
  }
  state.tables.planner_tasks.push(row)
  return row
}

test('alteração feita num dispositivo aparece no outro', async ({ browser }, info) => {
  const state = createMockState()
  const ipad = await device(browser, info, state)
  const phone = await device(browser, info, state)

  await ipad.page.goto('/tarefas')
  await ipad.page.getByLabel('Título da nova tarefa').fill('Comprar presente')
  await ipad.page.getByLabel('Título da nova tarefa').press('Enter')
  await expect.poll(() => state.tables.planner_tasks.length).toBe(1)

  await phone.page.goto('/tarefas')
  await expect(phone.page.getByRole('button', { name: /^Comprar presente/ })).toBeVisible()

  // Concluída no celular → some das abertas no iPad após sincronizar.
  await phone.page.getByLabel('Concluir Comprar presente').click()
  await expect.poll(() => state.tables.planner_tasks[0].status).toBe('done')
  await syncNow(ipad.page)
  await ipad.page.goto('/tarefas')
  await expect(ipad.page.getByText('Nenhuma tarefa com estes filtros')).toBeVisible()
  await ipad.context.close()
  await phone.context.close()
})

test('edição concorrente vira conflito e o usuário escolhe a versão', async ({ browser }, info) => {
  const state = createMockState()
  const task = seedTask(state, 'Relatório')
  const a = await device(browser, info, state)
  const b = await device(browser, info, state)
  await a.page.goto('/tarefas')
  await b.page.goto('/tarefas')
  await expect(b.page.getByRole('button', { name: /^Relatório/ })).toBeVisible()

  // B edita offline (sobre a versão 1).
  await setOffline(b, true)
  await b.page.getByRole('button', { name: /^Relatório/ }).click()
  await b.page.getByRole('dialog').getByLabel('Título').fill('Relatório (versão do celular)')
  await b.page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(b.page.getByRole('button', { name: /^Relatório \(versão do celular\)/ })).toBeVisible()

  // A edita online a mesma tarefa → servidor vai para a versão 2.
  await a.page.getByRole('button', { name: /^Relatório/ }).click()
  await a.page.getByRole('dialog').getByLabel('Título').fill('Relatório (versão do iPad)')
  await a.page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect.poll(() => task.title).toBe('Relatório (versão do iPad)')

  // B reconecta: nada é sobrescrito; o conflito aparece com as duas versões.
  await setOffline(b, false)
  await b.page.goto('/configuracoes')
  const issue = b.page.getByText('Alterações que precisam da sua decisão')
  await expect(issue).toBeVisible({ timeout: 20_000 })
  expect(task.title).toBe('Relatório (versão do iPad)')
  await expect(b.page.getByRole('cell', { name: 'Relatório (versão do celular)' })).toBeVisible()
  await expect(b.page.getByRole('cell', { name: 'Relatório (versão do iPad)' })).toBeVisible()

  await b.page.getByRole('button', { name: 'Manter minha versão' }).click()
  await expect.poll(() => task.title, { timeout: 20_000 }).toBe('Relatório (versão do celular)')
  expect(task.version).toBe(3)
  await expect(issue).toBeHidden()
  await a.context.close()
  await b.context.close()
})

test('usar a versão do servidor descarta a alteração local', async ({ browser }, info) => {
  const state = createMockState()
  const task = seedTask(state, 'Orçamento')
  const b = await device(browser, info, state)
  await b.page.goto('/tarefas')
  await expect(b.page.getByRole('button', { name: /^Orçamento/ })).toBeVisible()
  await setOffline(b, true)
  await b.page.getByRole('button', { name: /^Orçamento/ }).click()
  await b.page.getByRole('dialog').getByLabel('Título').fill('Orçamento local')
  await b.page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(b.page.getByRole('button', { name: /^Orçamento local/ })).toBeVisible()
  Object.assign(task, { title: 'Orçamento do servidor', version: 2, updated_at: new Date().toISOString() })
  await setOffline(b, false)
  await b.page.goto('/configuracoes')
  await b.page.getByRole('button', { name: 'Usar versão do servidor' }).click({ timeout: 20_000 })
  await b.page.goto('/tarefas')
  await expect(b.page.getByRole('button', { name: /^Orçamento do servidor/ })).toBeVisible()
  expect(task.title).toBe('Orçamento do servidor')
  await b.context.close()
})

test('exclusão num dispositivo não reaparece no outro', async ({ browser }, info) => {
  const state = createMockState()
  seedTask(state, 'Tarefa antiga')
  const a = await device(browser, info, state)
  const b = await device(browser, info, state)
  await a.page.goto('/tarefas')
  await b.page.goto('/tarefas')
  await expect(b.page.getByRole('button', { name: /^Tarefa antiga/ })).toBeVisible()

  await a.page.getByRole('button', { name: /^Tarefa antiga/ }).click()
  await a.page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click()
  await a.page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click()
  await expect.poll(() => state.tables.planner_tasks[0].deleted_at).toBeTruthy()

  await syncNow(b.page)
  await b.page.goto('/tarefas')
  await expect(b.page.getByText('Nenhuma tarefa ainda')).toBeVisible()
  await b.page.reload()
  await expect(b.page.getByText('Nenhuma tarefa ainda')).toBeVisible()
  await a.context.close()
  await b.context.close()
})

test('exporta os dados sincronizados em JSON, sem tokens', async ({ browser }, info) => {
  const state = createMockState()
  seedTask(state, 'Para exportar')
  const d = await device(browser, info, state)
  await d.page.goto('/tarefas')
  await expect(d.page.getByRole('button', { name: /^Para exportar/ })).toBeVisible()
  await d.page.goto('/configuracoes')
  const [download] = await Promise.all([d.page.waitForEvent('download'), d.page.getByRole('button', { name: 'Exportar' }).click()])
  expect(download.suggestedFilename()).toMatch(/^my-planner-export-\d{4}-\d{2}-\d{2}\.json$/)
  const text = await (await download.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString('utf8'))
  const data = JSON.parse(text)
  expect(data.format).toBe('my-planner-export')
  expect(data.tasks.map((t: { title: string }) => t.title)).toContain('Para exportar')
  expect(text).not.toMatch(/refresh_token|access_token/)
  await d.context.close()
})
