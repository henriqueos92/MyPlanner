import { expect, test, type Page } from './fixtures/test.ts'
import { createMockState, installMockBackend, seedOutlook, signInMock, type MockState } from './fixtures/mockBackend.ts'

/** Etapa 4 com backend SIMULADO: contas Outlook, filtros de origem, escrita e desconexão. */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

let state: MockState

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message))
  state = createMockState()
  seedOutlook(state)
  await installMockBackend(page, state)
  await signInMock(page, state)
})

async function openList(page: Page) {
  await page.goto('/agenda')
  await page.getByRole('radio', { name: 'Lista' }).click()
}

async function setSourceMode(page: Page, label: string) {
  await page.getByRole('button', { name: 'Filtros da agenda' }).click()
  await page.getByLabel('Filtro de agendas').selectOption({ label })
  await page.keyboard.press('Escape')
}

test('agendas pessoal e corporativa aparecem juntas, com a origem identificada', async ({ page }) => {
  await openList(page)
  await expect(page.getByRole('button', { name: /Dentista/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Reunião de diretoria/ })).toBeVisible()
  await page.getByRole('button', { name: /Reunião de diretoria/ }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Outlook · Empresa · Calendário')
  await expect(dialog).toContainText('Somente leitura')
  await expect(dialog.getByRole('link', { name: 'Abrir no Outlook' })).toHaveAttribute('href', /outlook\.office\.com/)
  await expect(dialog.getByRole('button', { name: 'Editar' })).toHaveCount(0)
})

test('filtro de origens oculta sem excluir e é lembrado', async ({ page }) => {
  await openList(page)
  await setSourceMode(page, 'Somente corporativa')
  await expect(page.getByRole('button', { name: /Reunião de diretoria/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Dentista/ })).toHaveCount(0)

  await setSourceMode(page, 'Somente My Planner')
  await expect(page.getByRole('button', { name: /Reunião de diretoria/ })).toHaveCount(0)

  await page.reload()
  await page.getByRole('radio', { name: 'Lista' }).click()
  await expect(page.getByRole('button', { name: /Dentista/ })).toHaveCount(0)
  await setSourceMode(page, 'Todas as agendas')
  await expect(page.getByRole('button', { name: /Dentista/ })).toBeVisible()
  expect(state.tables.external_events).toHaveLength(2)
})

test('Outlook é somente leitura: eventos do planner ficam só no planner', async ({ page }) => {
  await openList(page)
  await page.getByRole('button', { name: 'Novo evento' }).click()
  // O único destino é o próprio planner — mesmo que a conta tenha permissão de escrita.
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Salvar em')).toHaveCount(0)
  await dialog.getByLabel('Título').fill('Aniversário da Bia')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: /Aniversário da Bia/ })).toBeVisible()
  await expect.poll(() => state.tables.planner_events.some((e) => e.title === 'Aniversário da Bia')).toBe(true)
  expect(state.tables.external_events.some((e) => e.title === 'Aniversário da Bia')).toBe(false)

  // Evento vindo do Outlook abre só para leitura: não há como excluir nem editar.
  await page.getByRole('button', { name: /Dentista/ }).click()
  await expect(page.getByRole('dialog')).toContainText('Dentista')
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Excluir' })).toHaveCount(0)
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Salvar' })).toHaveCount(0)
  expect(state.functionCalls.some((c) => c.name === 'outlook-write')).toBe(false)
})

test('desconectar uma conta não afeta a outra', async ({ page }) => {
  await page.goto('/configuracoes/contas')
  await expect(page.getByRole('heading', { name: 'Empresa' })).toBeVisible()
  await page.getByRole('region', { name: 'Conta Empresa' }).getByRole('button', { name: 'Desconectar' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Desconectar' }).click()
  await expect(page.getByRole('heading', { name: 'Empresa' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Outlook pessoal' })).toBeVisible()

  await openList(page)
  await expect(page.getByRole('button', { name: /Dentista/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Reunião de diretoria/ })).toHaveCount(0)
})

test('erro de consentimento do administrador é explicado', async ({ page }) => {
  await page.goto('/configuracoes/contas?outlook=error&reason=admin_consent')
  await expect(page.getByText(/aprovação de um administrador/)).toBeVisible()
  await expect(page).toHaveURL(/\/configuracoes\/contas$/)
})

test('conectar conta leva ao login da Microsoft com o tipo escolhido', async ({ page }) => {
  state.tables.connected_accounts = []
  state.tables.external_calendars = []
  state.tables.external_events = []
  await page.route('https://login.microsoftonline.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Microsoft</h1>' }))
  await page.goto('/configuracoes/contas')
  await page.getByRole('button', { name: 'Outlook corporativo' }).click()
  await page.getByRole('button', { name: /Usar login da Microsoft/ }).click()
  // Somente leitura: não há opção de permitir escrita.
  await expect(page.getByRole('switch', { name: 'Permitir criar e editar eventos' })).toHaveCount(0)
  await expect(page.getByRole('dialog')).toContainText('nada do que você cria aqui vai para o Outlook')
  await page.getByRole('button', { name: 'Continuar para a Microsoft' }).click()
  await expect(page).toHaveURL(/login\.microsoftonline\.com/)
  expect(state.functionCalls.find((c) => c.name === 'microsoft-auth')?.body).toMatchObject({ account_kind: 'work', write: false })
})

test('função do Outlook ainda não publicada: mensagem clara em vez de erro técnico', async ({ page }) => {
  state.tables.connected_accounts = []
  await page.goto('/configuracoes/contas')
  // Sem a função publicada, o navegador nem recebe resposta (CORS/404 sem cabeçalhos).
  await page.route('**/functions/v1/microsoft-auth', (route) => route.abort('failed'))
  await page.getByRole('button', { name: 'Outlook pessoal' }).click()
  await page.getByRole('button', { name: /Usar login da Microsoft/ }).click()
  await page.getByRole('button', { name: 'Continuar para a Microsoft' }).click()
  await expect(page.getByText(/ainda não foi publicada no servidor/)).toBeVisible()
  await expect(page.getByText(/is not a function/)).toHaveCount(0)
})

test('conectar agenda pelo link ICS: eventos aparecem na agenda, somente leitura', async ({ page }) => {
  state.tables.connected_accounts = []
  state.tables.external_calendars = []
  state.tables.external_events = []
  await page.goto('/configuracoes/contas')
  await page.getByRole('button', { name: 'Outlook corporativo' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('nada do que você cria aqui vai para o Outlook')
  const link = dialog.getByLabel('Link do calendário (ICS)')
  await link.fill('https://exemplo.com/agenda.ics')
  await dialog.getByRole('button', { name: 'Conectar calendário' }).click()
  await expect(page.getByText('Por enquanto são aceitos links do Outlook')).toBeVisible()
  await link.fill('webcal://outlook.office365.com/owa/calendar/abc/def/calendar.ics')
  await dialog.getByRole('button', { name: 'Conectar calendário' }).click()
  await expect(page.getByText(/conectado: 1 compromisso/)).toBeVisible()
  expect(state.functionCalls.find((c) => c.name === 'ics-connect')?.body).toMatchObject({ account_kind: 'work', label: 'Outlook corporativo' })
  await expect(page.getByRole('region', { name: 'Conta Outlook corporativo' })).toContainText('Link de calendário')
  await page.goto('/agenda?visao=day')
  await expect(page.getByText('Reunião do link ICS').first()).toBeVisible()
})
