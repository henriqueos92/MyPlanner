import { expect, test, type Page } from './fixtures/test.ts'

/**
 * Fluxos completos contra um Supabase real (local). Requer:
 *   npx supabase start
 *   .env.local com a URL e a chave publicável do `npx supabase status`
 *   E2E_SUPABASE=1 npm run test:e2e
 */
test.skip(process.env.E2E_SUPABASE !== '1', 'Requer Supabase local (E2E_SUPABASE=1)')
test.describe.configure({ mode: 'serial' })

const password = 'Planner2026!'
const unique = () => `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`

async function signUp(page: Page, name: string, email: string) {
  await page.goto('/cadastro')
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByLabel('Confirmar senha').fill(password)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
}

async function openUserMenu(page: Page) {
  await page.getByRole('button', { name: 'Menu da conta' }).filter({ visible: true }).first().click()
}

test('cadastro cria workspace pessoal e sessão persiste após recarregar', async ({ page }) => {
  await signUp(page, 'Ana Teste', `ana-${unique()}@test.local`)
  await page.goto('/workspaces')
  await expect(page.getByRole('link', { name: 'Pessoal' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'Pessoal' })).toBeVisible()
})

test('logout e login', async ({ page }) => {
  const email = `bruno-${unique()}@test.local`
  await signUp(page, 'Bruno', email)
  await openUserMenu(page)
  await page.getByRole('menuitem', { name: 'Sair' }).click()
  await expect(page).toHaveURL(/\/entrar/)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(password)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()
})

test('cria workspace, convida membro e o convidado aceita', async ({ browser }) => {
  const owner = await browser.newPage()
  await owner.addInitScript(() => sessionStorage.setItem('my-planner-cover-opened', '1'))
  const guestEmail = `carla-${unique()}@test.local`
  await signUp(owner, 'Dono', `dono-${unique()}@test.local`)

  await owner.goto('/workspaces')
  await owner.getByRole('button', { name: 'Novo workspace' }).click()
  await owner.getByLabel('Nome').fill('Equipe E2E')
  await owner.getByRole('button', { name: 'Criar workspace' }).click()
  await expect(owner.getByRole('heading', { name: 'Equipe E2E' })).toBeVisible()

  await owner.getByRole('button', { name: 'Convidar' }).click()
  await owner.getByLabel('E-mail').fill(guestEmail)
  await owner.getByRole('button', { name: 'Criar convite' }).click()
  const link = await owner.getByLabel('Link do convite').inputValue()
  expect(link).toContain('/convite/')

  const guestContext = await browser.newContext()
  await guestContext.addInitScript(() => sessionStorage.setItem('my-planner-cover-opened', '1'))
  const guest = await guestContext.newPage()
  await signUp(guest, 'Carla', guestEmail)
  await guest.goto(new URL(link).pathname)
  await guest.getByRole('button', { name: 'Aceitar convite' }).click()
  await expect(guest.getByRole('heading', { name: 'Equipe E2E' })).toBeVisible()
  await expect(guest.getByText('Editor').first()).toBeVisible()

  // Isolamento: o convidado não enxerga o workspace pessoal do dono.
  await guest.goto('/workspaces')
  await expect(guest.getByRole('link', { name: 'Pessoal' })).toHaveCount(1)
  await guestContext.close()
})
