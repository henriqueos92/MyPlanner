import { expect, test, type Page } from './fixtures/test.ts'
import sharp from 'sharp'
import { createMockState, installMockBackend, seedOutlook, signInMock, type MockState } from './fixtures/mockBackend.ts'

/** Feriados, sincronizar no Dashboard, renomear página, ícones do workspace e ajuste de imagem. */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

let state: MockState
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  state = createMockState()
})

async function start(page: Page, outlook = false) {
  if (outlook) seedOutlook(state)
  await installMockBackend(page, state)
  await signInMock(page, state)
}

const live = (s: MockState, table: string) => s.tables[table].filter((r) => !r.deleted_at)

test('feriados nacionais aparecem sozinhos na agenda, somente leitura, e podem ser ocultados', async ({ page }) => {
  await start(page)
  await page.clock.setFixedTime(new Date('2026-12-20T10:00:00'))
  await page.goto('/agenda?data=2026-12-25&visao=list')
  await page.getByRole('radio', { name: 'Lista' }).click()
  const natal = page.getByRole('button', { name: /Natal/ }).first()
  await expect(natal).toBeVisible()
  await natal.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Feriados nacionais · Brasil')
  await expect(dialog.getByRole('button', { name: 'Editar' })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Excluir' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Filtros da agenda' }).click()
  await page.getByRole('checkbox', { name: /Feriados nacionais/ }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: /Natal/ })).toHaveCount(0)
  expect(state.tables.events ?? []).toHaveLength(0) // nada foi gravado como evento
})

test('Dashboard: sincronizar os calendários conectados', async ({ page }) => {
  await start(page, true)
  let calls = 0
  page.on('request', (r) => {
    if (r.url().includes('/functions/v1/outlook-sync')) calls++
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Sincronizar calendários conectados' }).click()
  await expect(page.getByText('Calendários atualizados.')).toBeVisible()
  expect(calls).toBeGreaterThan(0)
})

test('renomear página do diário pelo menu', async ({ page, viewport }) => {
  test.skip((viewport?.width ?? 1200) < 1024, 'barra de páginas fixa só em telas largas')
  await start(page)
  await page.goto('/cadernos')
  await page.getByRole('button', { name: 'Novo caderno' }).click()
  await page.getByRole('dialog').getByLabel('Título').fill('Diário de bordo')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByTestId('canvas-host')).toBeVisible()
  await page.getByRole('button', { name: 'Opções da página 1' }).click()
  await page.getByRole('menuitem', { name: 'Renomear' }).click()
  await page.getByRole('dialog').getByLabel('Nome da página').fill('Viagem a Ouro Preto')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('navigation', { name: 'Páginas' })).toContainText('Viagem a Ouro Preto')
  await expect.poll(() => live(state, 'notebook_pages')[0]?.title).toBe('Viagem a Ouro Preto')
})

test('workspace: ícone de uma pessoa disponível e só o nome é obrigatório', async ({ page }) => {
  await start(page)
  await page.goto('/workspaces')
  await page.getByRole('button', { name: /Novo workspace/ }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Ícone Pessoa', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: /^Ícone / })).toHaveCount(25)
  await dialog.getByRole('button', { name: 'Ícone Pessoa', exact: true }).click()
  await dialog.getByLabel('Nome').fill('Freelas')
  await dialog.getByRole('button', { name: 'Criar workspace' }).click()
  // Sem descrição e com a cor padrão: o pedido sai só com o nome preenchido.
  await expect.poll(() => state.rpcCalls.find((c) => c.fn === 'create_workspace')?.body).toMatchObject({ p_name: 'Freelas', p_icon: 'user', p_description: '' })
})

test('imagem do caderno: girar, redimensionar, recortar e excluir', async ({ page }) => {
  await start(page)
  await page.goto('/cadernos')
  await page.getByRole('button', { name: 'Novo caderno' }).click()
  await page.getByRole('dialog').getByLabel('Título').fill('Fotos')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByTestId('canvas-host')).toBeVisible()
  const png = await sharp({ create: { width: 160, height: 80, channels: 3, background: '#A3B5A5' } }).png().toBuffer()
  await page.getByLabel('Arquivo de imagem').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png })
  await expect.poll(() => live(state, 'notebook_items').length).toBe(1)

  await page.getByRole('radio', { name: 'Seleção' }).click()
  const box = (await page.getByTestId('canvas-host').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('button', { name: 'Ajustar imagem' }).click()
  const dialog = page.getByRole('dialog', { name: 'Ajustar imagem' })
  await dialog.getByRole('button', { name: 'Girar à direita' }).click()
  // Recorta pela alça do canto inferior direito.
  const handle = dialog.getByRole('button', { name: 'Canto inferior direito do recorte' })
  await handle.focus()
  for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowLeft')
  await dialog.getByLabel('Largura da imagem').fill('300')
  await dialog.getByRole('button', { name: 'Aplicar' }).click()
  await expect(page.getByText('Imagem ajustada.')).toBeVisible()
  await expect.poll(() => live(state, 'notebook_items')[0]?.rotation).toBe(90)
  const item = live(state, 'notebook_items')[0]
  expect(item.w).toBe(300)
  expect(Number(item.crop_w)).toBeCloseTo(0.75, 2)
  expect(Number(item.h)).toBeGreaterThan(Number(item.w)) // girada: fica em pé

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.getByRole('button', { name: 'Excluir imagem' }).click()
  await expect.poll(() => live(state, 'notebook_items').length).toBe(0)
})
