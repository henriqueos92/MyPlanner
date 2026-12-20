import { test } from './fixtures/test.ts'
import { createMockState, installMockBackend, seedOutlook, signInMock, type MockState } from './fixtures/mockBackend.ts'

/**
 * Capturas para revisão visual (não é teste funcional). Executar com:
 *   SCREENSHOTS=1 npx playwright test screenshots --project=ipad-landscape --project=iphone
 * Os dados abaixo existem apenas no backend simulado dos testes.
 */
test.skip(process.env.SCREENSHOTS !== '1', 'Somente sob demanda')

function seed(state: MockState) {
  const ws = state.tables.workspaces[0].id as string
  const base = { workspace_id: ws, created_by: state.user.id, updated_by: state.user.id, created_at: '', updated_at: new Date().toISOString(), version: 1, deleted_at: null }
  const day = (offset: number, h: number, m = 0) => {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    d.setHours(h, m, 0, 0)
    return d.toISOString()
  }
  const allDay = (offset: number) => {
    const d = new Date()
    d.setDate(d.getDate() + offset)
    return `${d.toISOString().slice(0, 10)}T00:00:00.000Z`
  }
  const cat = (id: string, name: string, color: string) => ({ ...base, id, name, color, kind: 'any', sort_order: 0 })
  state.tables.planner_categories = [cat('c1', 'Trabalho', '#A3B5A5'), cat('c2', 'Saúde', '#B9C5A6'), cat('c3', 'Família', '#E4C6A5'), cat('c4', 'Reuniões', '#BBC9D2')]
  const ev = (id: string, title: string, s: string, e: string, extra: Record<string, unknown> = {}) => ({
    ...base, id, title, description: '', location: '', starts_at: s, ends_at: e, all_day: false, timezone: 'America/Sao_Paulo',
    recurrence_rule: null, recurrence_exdates: [], recurrence_parent_id: null, original_start: null, category_id: null, color: null,
    reminder_minutes: [], attendees: [], ...extra,
  })
  state.tables.planner_events = [
    ev('e1', 'Reunião de planejamento', day(0, 9), day(0, 10, 30), { category_id: 'c4', location: 'Sala 2' }),
    ev('e2', 'Revisão com cliente', day(0, 10), day(0, 11), { category_id: 'c1' }),
    ev('e3', 'Consulta médica', day(1, 14), day(1, 15), { category_id: 'c2', location: 'Clínica Central' }),
    ev('e4', 'Academia', day(-3, 7), day(-3, 8), { category_id: 'c2', recurrence_rule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR' }),
    ev('e5', 'Aniversário da Júlia', allDay(2), allDay(3), { all_day: true, category_id: 'c3' }),
    ev('e6', 'Almoço em família', day(3, 12), day(3, 13, 30), { category_id: 'c3' }),
    ev('e7', 'Sprint review', day(2, 16), day(2, 17), { category_id: 'c1' }),
  ]
  const task = (id: string, title: string, due: number | null, extra: Record<string, unknown> = {}) => {
    const d = new Date()
    if (due !== null) d.setDate(d.getDate() + due)
    return { ...base, id, title, description: '', status: 'todo', priority: 'medium', start_date: null, due_date: due === null ? null : d.toISOString().slice(0, 10), due_time: null, category_id: null, assignee_id: null, event_id: null, completed_at: null, sort_order: 0, ...extra }
  }
  state.tables.planner_tasks = [
    task('t1', 'Enviar proposta revisada', -1, { priority: 'urgent', category_id: 'c1' }),
    task('t2', 'Pagar conta de luz', 0, { priority: 'high' }),
    task('t3', 'Preparar apresentação', 2, { status: 'in_progress', category_id: 'c1' }),
    task('t4', 'Agendar revisão do carro', null, { priority: 'low' }),
  ]
  state.tables.reminders = [
    { ...base, id: 'r1', title: 'Renovar CNH', notes: '', remind_at: day(1, 9), recurrence_rule: null, event_id: null, task_id: null, completed_at: null },
  ]
}

for (const scheme of ['light', 'dark'] as const) {
  test(`capturas ${scheme}`, async ({ page }, info) => {
    const state = createMockState()
    seed(state)
    seedOutlook(state)
    await installMockBackend(page, state)
    await signInMock(page, state)
    await page.emulateMedia({ colorScheme: scheme })
    await page.addInitScript(() => localStorage.setItem('my-planner-theme', 'system'))
    const shot = async (name: string) => {
      await page.waitForTimeout(700)
      await page.screenshot({ path: `docs/screenshots/etapa3-${info.project.name}-${scheme}-${name}.png` })
    }
    await page.goto('/')
    await shot('dashboard')
    await page.goto('/agenda')
    await page.getByRole('radio', { name: 'Semana' }).click()
    await shot('semana')
    await page.getByRole('radio', { name: 'Mês' }).click()
    await shot('mes')
    await page.goto('/tarefas')
    await shot('tarefas')
    await page.goto('/configuracoes/contas')
    await page.getByRole('region', { name: 'Conta Empresa' }).waitFor()
    await shot('contas')
  })
}

test('capturas cadernos', async ({ page }, info) => {
  const state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)
  await page.goto('/cadernos')
  await page.getByRole('button', { name: 'Novo caderno' }).click()
  await page.getByRole('dialog').getByLabel('Título').fill('Reuniões de produto')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  const host = page.getByTestId('canvas-host')
  await host.waitFor()
  const box = (await host.boundingBox())!
  // Escreve "Oi" e sublinha com a "caneta" (pressão variável), e marca com o marca-texto.
  const strokes: [number, number][][] = [
    [[0.2, 0.15], [0.2, 0.25]],
    [[0.2, 0.2], [0.27, 0.2]],
    [[0.27, 0.15], [0.27, 0.25]],
    [[0.32, 0.18], [0.32, 0.25]],
    [[0.18, 0.28], [0.6, 0.29]],
  ]
  for (const s of strokes) {
    await page.evaluate(
      ({ pts, box }) => {
        const target = document.querySelector('[data-testid="canvas-host"] canvas:last-child')!
        const fire = (type: string, x: number, y: number, p: number) =>
          target.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', pressure: p, clientX: box.x + box.width * x, clientY: box.y + box.height * y, bubbles: true, buttons: 1 }))
        const [[x0, y0], [x1, y1]] = pts
        fire('pointerdown', x0, y0, 0.2)
        for (let i = 1; i <= 20; i++) fire('pointermove', x0 + ((x1 - x0) * i) / 20, y0 + ((y1 - y0) * i) / 20, 0.2 + Math.sin((i / 20) * Math.PI) * 0.7)
        fire('pointerup', x1, y1, 0)
      },
      { pts: s, box },
    )
  }
  await page.getByRole('radio', { name: 'Marca-texto' }).click()
  await page.mouse.move(box.x + box.width * 0.18, box.y + box.height * 0.4)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 10 })
  await page.mouse.up()
  await page.getByRole('radio', { name: 'Caneta' }).click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: `docs/screenshots/etapa5-${info.project.name}-caderno.png` })
  await page.goto('/cadernos')
  await page.getByRole('link', { name: /Abrir caderno/ }).first().waitFor()
  await page.screenshot({ path: `docs/screenshots/etapa5-${info.project.name}-cadernos.png` })
})
