import { test as base } from '@playwright/test'

export { expect, type Page } from '@playwright/test'

/**
 * `test` dos E2E: por padrão já considera a capa aberta (como quem tocou nela),
 * para que cada spec teste a sua tela. Use `test.use({ cover: true })` para vê-la.
 */
export const test = base.extend<{ cover: boolean }>({
  cover: [false, { option: true }],
  page: async ({ page, cover }, provide) => {
    if (!cover) await page.addInitScript(() => sessionStorage.setItem('my-planner-cover-opened', '1'))
    await provide(page)
  },
})
