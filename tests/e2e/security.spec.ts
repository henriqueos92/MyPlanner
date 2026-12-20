import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from './fixtures/test.ts'
import { createMockState, installMockBackend, MOCK_URL, signInMock } from './fixtures/mockBackend.ts'

/**
 * A CSP de produção (public/_headers) é aplicada às páginas servidas pelo preview e o
 * app precisa funcionar sem nenhuma violação. A origem do backend simulado é acrescentada
 * ao connect-src apenas no teste (em produção: https://*.supabase.co).
 */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

const headersFile = readFileSync(join(import.meta.dirname, '..', '..', 'public', '_headers'), 'utf8')
const csp = /Content-Security-Policy: (.+)/.exec(headersFile)![1].replace('connect-src ', `connect-src ${MOCK_URL} ws://127.0.0.1:54399 `)

test('o app funciona com a Content-Security-Policy de produção', async ({ page }) => {
  const violations: string[] = []
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text())
  })
  await page.route('http://localhost:4173/**', async (route) => {
    const res = await route.fetch()
    const headers = { ...res.headers(), 'content-security-policy': csp }
    await route.fulfill({ response: res, headers })
  })
  const state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)

  for (const path of ['/', '/agenda', '/tarefas', '/lembretes', '/cadernos', '/configuracoes', '/configuracoes/contas', '/workspaces']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    await expect(page.getByRole('heading').first()).toBeVisible()
  }
  // Editor de escrita (canvas) e tema escuro aplicado pelo script externo.
  await page.goto('/cadernos')
  await page.getByRole('button', { name: 'Novo caderno' }).click()
  await page.getByRole('dialog').getByLabel('Título').fill('CSP')
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByTestId('canvas-host')).toBeVisible()
  expect(violations).toEqual([])
})

test('tema escuro é aplicado antes da renderização pelo script externo', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/entrar')
  expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(true)
  const scripts = await page.evaluate(() => [...document.querySelectorAll('script:not([src])')].map((s) => s.textContent?.trim()).filter(Boolean))
  expect(scripts, 'nenhum script embutido (CSP sem unsafe-inline)').toEqual([])
})
