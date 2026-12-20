import { expect, test, type Page } from './fixtures/test.ts'
import sharp from 'sharp'
import { createMockState, installMockBackend, signInMock, type MockState } from './fixtures/mockBackend.ts'

/** Etapa 5 com backend SIMULADO: cadernos, páginas, escrita manual, texto, imagens e offline. */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

let state: MockState
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)
})

const live = (s: MockState, table: string) => s.tables[table].filter((r) => !r.deleted_at)

async function createNotebook(page: Page, title = 'Reuniões') {
  await page.goto('/cadernos')
  await page.getByRole('button', { name: 'Novo caderno' }).click()
  await page.getByRole('dialog').getByLabel('Título').fill(title)
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.getByTestId('canvas-host')).toBeVisible()
}

/** Desenha com Pointer Events; tipo "pen" simula o Apple Pencil (com pressão). */
async function draw(page: Page, from: [number, number], to: [number, number], pointerType: 'mouse' | 'pen' = 'mouse') {
  const box = (await page.getByTestId('canvas-host').boundingBox())!
  const x0 = box.x + box.width * from[0]
  const y0 = box.y + box.height * from[1]
  const x1 = box.x + box.width * to[0]
  const y1 = box.y + box.height * to[1]
  if (pointerType === 'mouse') {
    await page.mouse.move(x0, y0)
    await page.mouse.down()
    for (let i = 1; i <= 12; i++) await page.mouse.move(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12)
    await page.mouse.up()
    return
  }
  await page.evaluate(
    ({ x0, y0, x1, y1 }) => {
      const target = document.querySelector('[data-testid="canvas-host"] canvas:last-child')!
      const fire = (type: string, x: number, y: number, pressure: number) =>
        target.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'pen', pressure, clientX: x, clientY: y, bubbles: true, button: 0, buttons: 1 }))
      fire('pointerdown', x0, y0, 0.3)
      for (let i = 1; i <= 12; i++) fire('pointermove', x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12, 0.3 + i * 0.05)
      fire('pointerup', x1, y1, 0)
    },
    { x0, y0, x1, y1 },
  )
}

async function localCount(page: Page, store: string) {
  return page.evaluate(async (store) => {
    const dbs = await indexedDB.databases()
    const name = dbs.find((d) => d.name?.startsWith('my-planner-'))!.name!
    return new Promise<number>((resolve) => {
      const req = indexedDB.open(name)
      req.onsuccess = () => {
        const all = req.result.transaction(store, 'readonly').objectStore(store).getAll()
        all.onsuccess = () => {
          resolve((all.result as { deleted_at: string | null }[]).filter((r) => !r.deleted_at).length)
          req.result.close()
        }
      }
    })
  }, store)
}

test('cria caderno com página e escreve à mão; persiste e sincroniza', async ({ page }) => {
  await createNotebook(page)
  await expect.poll(() => live(state, 'notebook_pages').length).toBe(1)

  await draw(page, [0.3, 0.3], [0.6, 0.35])
  await draw(page, [0.3, 0.45], [0.6, 0.5], 'pen')
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(2)
  const pen = state.tables.notebook_strokes.find((s) => (s.points as number[][]).some((p) => p[2] > 0.5))
  expect(pen, 'traço da caneta guarda a pressão').toBeTruthy()

  // Com caneta detectada, o ajuste "Desenhar com o dedo" some (dedo só navega).
  await expect(page.getByRole('switch', { name: 'Desenhar com o dedo' })).toBeHidden()

  await page.reload()
  await expect(page.getByTestId('canvas-host')).toBeVisible()
  await expect.poll(() => localCount(page, 'strokes')).toBe(2)
  const batch = state.rpcCalls.find((c) => c.fn === 'apply_operations')
  expect(batch, 'traços enviados em lote').toBeTruthy()
})

test('desfazer, refazer e borracha preservam o mesmo traço', async ({ page }) => {
  await createNotebook(page)
  await draw(page, [0.3, 0.3], [0.7, 0.3])
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(1)
  const id = state.tables.notebook_strokes[0].id

  await page.getByRole('button', { name: 'Desfazer' }).click()
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(0)
  await page.getByRole('button', { name: 'Refazer' }).click()
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(1)
  expect(state.tables.notebook_strokes).toHaveLength(1) // restaurado, não duplicado
  expect(state.tables.notebook_strokes[0].id).toBe(id)

  await page.getByRole('radio', { name: 'Borracha' }).click()
  await draw(page, [0.5, 0.2], [0.5, 0.4])
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(0)
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(1)
})

test('seleção por laço move os traços', async ({ page }) => {
  await createNotebook(page)
  await draw(page, [0.4, 0.3], [0.5, 0.3])
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(1)
  const before = (state.tables.notebook_strokes[0].points as number[][])[0][0]
  await page.getByRole('radio', { name: 'Seleção' }).click()
  // Laço ao redor do traço.
  const box = (await page.getByTestId('canvas-host').boundingBox())!
  const pt = (fx: number, fy: number) => [box.x + box.width * fx, box.y + box.height * fy] as const
  await page.mouse.move(...pt(0.35, 0.25))
  await page.mouse.down()
  for (const [fx, fy] of [[0.55, 0.25], [0.55, 0.35], [0.35, 0.35], [0.35, 0.26]]) await page.mouse.move(...pt(fx, fy), { steps: 4 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Apagar seleção' })).toBeVisible()
  // Arrasta a seleção.
  await page.mouse.move(...pt(0.45, 0.3))
  await page.mouse.down()
  await page.mouse.move(...pt(0.45, 0.5), { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => (state.tables.notebook_strokes[0].points as number[][])[0][0]).toBeCloseTo(before, 0)
  await expect.poll(() => (state.tables.notebook_strokes[0].points as number[][])[0][1]).toBeGreaterThan(100)
})

test('texto digitado na folha: salvo, com fonte escolhida, visível na escrita e na busca', async ({ page }) => {
  await createNotebook(page, 'Projeto Alfa')
  await page.getByRole('radio', { name: 'Texto', exact: true }).click()
  await page.getByLabel('Título da página').fill('Kickoff')
  const sheet = page.getByLabel('Texto da página')
  await sheet.fill('Definir orçamento com o financeiro até sexta.')
  await expect.poll(() => state.tables.notebook_pages[0]?.body).toBe('Definir orçamento com o financeiro até sexta.')
  // Uma linha de texto por pauta (32 px lógicos).
  await expect(sheet).toHaveCSS('line-height', '32px')
  await page.getByRole('radio', { name: 'Cursiva' }).click()
  await expect.poll(() => state.tables.notebook_pages[0]?.text_font).toBe('script')
  await expect(sheet).toHaveCSS('font-family', /Dancing Script/)
  // De volta à escrita à mão: o texto continua na folha (desenhado no canvas).
  await page.getByRole('radio', { name: 'Escrita', exact: true }).click()
  await expect(page.getByTestId('canvas-host')).toBeVisible()
  await page.goto('/cadernos')
  await page.getByLabel('Buscar anotações').fill('orçamento')
  await expect(page.getByRole('link', { name: /Projeto Alfa · Kickoff/ })).toBeVisible()
  await page.getByRole('link', { name: /Projeto Alfa · Kickoff/ }).click()
  await expect(page.getByRole('heading', { name: 'Projeto Alfa' })).toBeVisible()
})

test('páginas: adicionar, duplicar com traços e excluir', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1200) < 1024, 'barra de páginas fixa só em telas largas')
  await createNotebook(page)
  await draw(page, [0.3, 0.3], [0.6, 0.3])
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(1)
  await page.getByRole('button', { name: 'Opções da página 1' }).click()
  await page.getByRole('menuitem', { name: 'Duplicar' }).click()
  await expect.poll(() => live(state, 'notebook_pages').length).toBe(2)
  await expect.poll(() => live(state, 'notebook_strokes').length).toBe(2)
  await page.getByRole('button', { name: 'Nova página' }).click()
  await expect.poll(() => live(state, 'notebook_pages').length).toBe(3)
  await page.getByRole('button', { name: 'Opções da página 3' }).click()
  await page.getByRole('menuitem', { name: 'Excluir página' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click()
  await expect.poll(() => live(state, 'notebook_pages').length).toBe(2)
})

test('imagem inserida é enviada ao Storage e aparece na página', async ({ page }) => {
  await createNotebook(page)
  const png = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#A3B5A5' } }).png().toBuffer()
  await page.getByLabel('Arquivo de imagem').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByText('Imagem inserida.')).toBeVisible()
  await expect.poll(() => live(state, 'notebook_items').length).toBe(1)
  await expect.poll(() => state.storage.size).toBe(1)
  const item = state.tables.notebook_items[0]
  expect([...state.storage.keys()][0]).toBe(item.storage_path)
  expect(String(item.storage_path)).toMatch(new RegExp(`^${state.tables.workspaces[0].id}/`))
})

test('escrita offline é guardada e enviada ao reconectar', async ({ page, context }) => {
  await createNotebook(page)
  await expect.poll(() => live(state, 'notebook_pages').length).toBe(1)
  state.offline = true
  await context.setOffline(true)
  await draw(page, [0.3, 0.3], [0.6, 0.3])
  await draw(page, [0.3, 0.4], [0.6, 0.4])
  await expect.poll(() => localCount(page, 'strokes')).toBe(2)
  expect(live(state, 'notebook_strokes')).toHaveLength(0)
  state.offline = false
  await context.setOffline(false)
  await expect.poll(() => live(state, 'notebook_strokes').length, { timeout: 20_000 }).toBe(2)
})
