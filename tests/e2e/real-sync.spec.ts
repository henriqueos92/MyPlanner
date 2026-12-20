import { execFileSync } from 'node:child_process'
import { expect, test, type Page } from './fixtures/test.ts'
import sharp from 'sharp'

/**
 * Sincronização de ponta a ponta contra um Supabase REAL local: o "aparelho A" cria dados de todos
 * os tipos; o "aparelho B" (outro navegador, banco local vazio) entra com a mesma conta e recebe tudo
 * do servidor. Confere também no Postgres (RLS, apply_operation, triggers e Storage de verdade).
 *
 *   npx supabase start && E2E_SUPABASE=1 npx playwright test real-sync
 */
test.skip(process.env.E2E_SUPABASE !== '1', 'Requer Supabase local (E2E_SUPABASE=1)')
test.setTimeout(180_000)

const password = 'Planner2026!'
const DB_CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? 'supabase_db_my-planner'

function sql(query: string): string {
  return execFileSync('docker', ['exec', DB_CONTAINER, 'psql', '-U', 'postgres', '-tAc', query], { encoding: 'utf8' }).trim()
}

async function outboxCount(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const name = (await indexedDB.databases()).find((d) => d.name?.startsWith('my-planner-'))?.name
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
const synced = (page: Page) => expect.poll(() => outboxCount(page), { timeout: 30_000 }).toBe(0)

async function goTo(page: Page, path: string) {
  await page.goto(path)
  await expect(page.locator('main')).toBeVisible()
}

test('dados criados em um aparelho chegam a outro pelo servidor', async ({ browser }, info) => {
  test.skip(info.project.name !== 'desktop-chromium' && info.project.name !== 'ipad-landscape', 'Roda em um desktop e um iPad')
  const email = `sync-${Date.now()}@test.local`

  // ---------------- aparelho A
  const ctxA = await browser.newContext()
  await ctxA.addInitScript(() => sessionStorage.setItem('my-planner-cover-opened', '1'))
  const a = await ctxA.newPage()
  await a.goto('/cadastro')
  await a.getByLabel('Nome').fill('Carla Sync')
  await a.getByLabel('E-mail').fill(email)
  await a.getByLabel('Senha', { exact: true }).fill(password)
  await a.getByLabel('Confirmar senha').fill(password)
  await a.getByRole('button', { name: 'Criar conta' }).click()
  await expect(a.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()

  // projeto + tarefa vinculada concluída
  await goTo(a, '/projetos')
  await a.getByRole('button', { name: 'Novo projeto' }).first().click()
  await a.getByRole('dialog').getByLabel('Nome').fill('Projeto Real')
  await a.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(a.getByRole('heading', { name: 'Projeto Real' })).toBeVisible()
  await a.getByRole('link', { name: 'Ver tarefas' }).click()
  await a.getByLabel('Título da nova tarefa').fill('Tarefa Real')
  await a.getByLabel('Título da nova tarefa').press('Enter')
  await a.getByLabel('Concluir Tarefa Real').click()
  await expect(a.getByLabel('Concluir Tarefa Real')).toBeHidden()

  // meta que atinge o alvo (trigger do banco marca concluída)
  await goTo(a, '/projetos?aba=metas')
  await a.getByRole('button', { name: 'Nova meta' }).first().click()
  const goal = a.getByRole('dialog')
  await goal.getByLabel('Meta', { exact: true }).fill('Meta Real')
  await goal.getByLabel('Atual').fill('5')
  await goal.getByLabel('Alvo', { exact: true }).fill('5')
  await goal.getByRole('button', { name: 'Salvar' }).click()
  await expect(a.getByRole('heading', { name: 'Meta Real' })).toBeVisible()

  // hábito marcado hoje
  await goTo(a, '/projetos?aba=habitos')
  await a.getByRole('button', { name: 'Novo hábito' }).first().click()
  await a.getByRole('dialog').getByLabel('Hábito').fill('Hábito Real')
  await a.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await a.getByRole('button', { name: /^Hábito Real, / }).last().click()
  await expect(a.getByRole('button', { name: /^Hábito Real, / }).last()).toHaveAttribute('aria-pressed', 'true')

  // evento
  await goTo(a, '/agenda')
  await a.getByRole('radio', { name: 'Lista' }).click()
  await a.getByRole('button', { name: 'Novo evento' }).click()
  await a.getByRole('dialog').getByLabel('Título').fill('Evento Real')
  await a.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(a.getByRole('button', { name: /Evento Real/ })).toBeVisible()

  // caderno com traço e imagem (Storage)
  await goTo(a, '/cadernos')
  await a.getByRole('button', { name: 'Novo caderno' }).click()
  await a.getByRole('dialog').getByLabel('Título').fill('Caderno Real')
  await a.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  const host = a.getByTestId('canvas-host')
  await expect(host).toBeVisible()
  const box = (await host.boundingBox())!
  await a.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3)
  await a.mouse.down()
  for (let i = 1; i <= 10; i++) await a.mouse.move(box.x + box.width * (0.3 + i * 0.03), box.y + box.height * 0.3)
  await a.mouse.up()
  const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#536B5B' } }).png().toBuffer()
  await a.getByLabel('Arquivo de imagem').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png })
  await expect(a.getByText('Imagem inserida.')).toBeVisible()
  await synced(a)

  // ---------------- conferência no Postgres
  const uid = sql(`select id from auth.users where email = '${email}'`)
  expect(uid).toMatch(/^[0-9a-f-]{36}$/)
  const count = (table: string, where = 'true') => Number(sql(`select count(*) from public.${table} where created_by = '${uid}' and deleted_at is null and ${where}`))
  await expect.poll(() => count('planner_tasks', `status = 'done' and completed_at is not null and project_id is not null`)).toBe(1)
  expect(count('planner_projects')).toBe(1)
  expect(count('planner_goals', 'completed_at is not null')).toBe(1)
  expect(count('habit_logs')).toBe(1)
  expect(count('planner_events')).toBe(1)
  expect(count('notebook_strokes')).toBe(1)
  await expect.poll(() => count('notebook_items')).toBe(1)
  const path = sql(`select storage_path from public.notebook_items where created_by = '${uid}'`)
  await expect.poll(() => Number(sql(`select count(*) from storage.objects where bucket_id = 'notebook-media' and name = '${path}'`))).toBe(1)

  // ---------------- aparelho B (navegador limpo)
  const ctxB = await browser.newContext()
  await ctxB.addInitScript(() => sessionStorage.setItem('my-planner-cover-opened', '1'))
  const b = await ctxB.newPage()
  await b.goto('/entrar')
  await b.getByLabel('E-mail').fill(email)
  await b.getByLabel('Senha').fill(password)
  await b.getByRole('button', { name: 'Entrar' }).click()
  await expect(b.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()

  await goTo(b, '/projetos')
  await expect(b.getByRole('heading', { name: 'Projeto Real' })).toBeVisible({ timeout: 30_000 })
  await expect(b.getByText('1 de 1 tarefas')).toBeVisible()
  await goTo(b, '/projetos?aba=metas')
  await expect(b.getByRole('heading', { name: 'Meta Real' })).toBeVisible()
  await expect(b.getByText('Concluída')).toBeVisible()
  await goTo(b, '/projetos?aba=habitos')
  await expect(b.getByRole('button', { name: /^Hábito Real, / }).last()).toHaveAttribute('aria-pressed', 'true')
  await goTo(b, '/agenda')
  await b.getByRole('radio', { name: 'Lista' }).click()
  await expect(b.getByRole('button', { name: /Evento Real/ })).toBeVisible()
  await goTo(b, '/cadernos')
  await b.getByRole('link', { name: /Caderno Real/ }).click()
  await expect(b.getByTestId('canvas-host')).toBeVisible()

  // ---------------- alteração em B chega em A (Realtime/pull)
  await goTo(b, '/tarefas')
  await b.getByLabel('Título da nova tarefa').fill('Tarefa do aparelho B')
  await b.getByLabel('Título da nova tarefa').press('Enter')
  await synced(b)
  await goTo(a, '/tarefas')
  await expect(a.getByRole('button', { name: /^Tarefa do aparelho B/ })).toBeVisible({ timeout: 30_000 })
})
