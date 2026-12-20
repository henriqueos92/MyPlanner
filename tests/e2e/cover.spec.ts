import { createMockState, installMockBackend, signInMock } from './fixtures/mockBackend.ts'
import { expect, test } from './fixtures/test.ts'

test.use({ cover: true })

test('capa da agenda: abre com um toque, segue o tema e pode ser desligada', async ({ page }) => {
  test.setTimeout(90_000)
  const state = createMockState()
  await installMockBackend(page, state)
  await signInMock(page, state)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.goto('/')
  const cover = page.getByRole('button', { name: 'Abrir o planner (capa Terracota)' })
  await expect(cover).toBeVisible()
  await expect(cover).toBeFocused()
  await expect(page.getByTestId('planner-cover').locator('img')).toHaveAttribute('src', '/covers/terracotta.webp')
  await cover.click()
  await expect(page.getByTestId('planner-cover')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /Bom dia|Boa tarde|Boa noite/ })).toBeVisible()

  // Trocar de tela não traz a capa de volta.
  await page.goto('/configuracoes') // mesma sessão da aba
  await expect(page).toHaveURL(/configuracoes/)
  await expect(page.getByTestId('planner-cover')).toHaveCount(0)

  // Escolher o tema troca as cores e a capa.
  await page.getByRole('radio', { name: /Bordô/ }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'bordo')
  await expect(page.getByRole('radio', { name: /Bordô/ })).toHaveAttribute('aria-checked', 'true')

  // Abrir o app de novo (nova sessão da aba) mostra a capa do tema escolhido.
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'bordo')
  await expect(page.getByRole('button', { name: 'Abrir o planner (capa Bordô)' })).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('planner-cover')).toHaveCount(0)

  // Desligar a capa.
  await page.getByRole('switch', { name: 'Mostrar a capa ao abrir' }).click()
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible()
  await expect(page.getByTestId('planner-cover')).toHaveCount(0)
})
