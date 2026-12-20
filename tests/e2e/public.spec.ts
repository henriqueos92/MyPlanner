import { expect, test } from './fixtures/test.ts'

test.describe('acesso público', () => {
  test('rota protegida redireciona para entrar preservando o destino', async ({ page }) => {
    await page.goto('/workspaces')
    await expect(page).toHaveURL(/\/entrar\?next=%2Fworkspaces/)
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
  })

  test('valida o formulário de login', async ({ page }) => {
    await page.goto('/entrar')
    await page.getByRole('button', { name: 'Entrar' }).click()
    await expect(page.getByText('Informe um e-mail válido')).toBeVisible()
    await expect(page.getByText('Informe sua senha')).toBeVisible()
  })

  test('cadastro valida senha forte e confirmação', async ({ page }) => {
    await page.goto('/entrar')
    await page.getByRole('link', { name: 'Criar conta' }).click()
    await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible()
    await page.getByLabel('Nome').fill('Ana')
    await page.getByLabel('E-mail').fill('ana@exemplo.com')
    await page.getByLabel('Senha', { exact: true }).fill('somenteletras')
    await page.getByLabel('Confirmar senha').fill('outra')
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await expect(page.getByText('Inclua ao menos um número')).toBeVisible()
    await expect(page.getByText('As senhas não conferem')).toBeVisible()
  })

  test('recuperação de senha acessível a partir do login', async ({ page }) => {
    await page.goto('/entrar')
    await page.getByRole('link', { name: 'Esqueci minha senha' }).click()
    await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible()
  })

  test('alvos de toque têm ao menos 44px de altura', async ({ page }) => {
    await page.goto('/entrar')
    for (const el of [page.getByLabel('E-mail'), page.getByRole('button', { name: 'Entrar' })]) {
      const box = await el.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
  })

  test('não há rolagem horizontal', async ({ page }) => {
    await page.goto('/entrar')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})

test.describe('layout responsivo', () => {
  test('painel da marca aparece no iPad em paisagem e some no iPhone', async ({ page }, info) => {
    await page.goto('/entrar')
    const brand = page.getByRole('heading', { name: /Sua rotina, com calma/ })
    if (info.project.name === 'ipad-landscape' || info.project.name === 'desktop-chromium') {
      await expect(brand).toBeVisible()
    } else {
      await expect(brand).toBeHidden()
    }
  })

  test('tema escuro do sistema é aplicado', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.goto('/entrar')
    await expect(page.locator('html')).toHaveClass(/dark/)
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(bg).toBe('rgb(34, 28, 24)') // #221c18 (papel escuro da terracota)
  })
})

test.describe('PWA', () => {
  test.use({ serviceWorkers: 'allow' })
  test('manifest instalável com ícones e modo standalone', async ({ request }) => {
    const res = await request.get('/manifest.webmanifest')
    expect(res.ok()).toBeTruthy()
    const manifest = await res.json()
    expect(manifest).toMatchObject({ name: 'My Planner', display: 'standalone', start_url: '/', lang: 'pt-BR' })
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes)
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']))
    for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBeTruthy()
    expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBeTruthy()
  })

  test('app abre offline depois da primeira visita', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desktop-chromium', 'Service Worker no Playwright é suportado apenas no Chromium')
    await page.goto('/entrar')
    await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      return reg.active?.state
    })
    await page.reload()
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    await context.setOffline(true)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible()
    await context.setOffline(false)
  })
})
