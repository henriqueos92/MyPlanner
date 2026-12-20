import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from './fixtures/test.ts'
import { createMockState, installMockBackend, seedOutlook, signInMock } from './fixtures/mockBackend.ts'

/**
 * Auditoria de acessibilidade (WCAG 2.1 A/AA) com axe-core em todas as telas,
 * nos temas claro e escuro. Falha em qualquer violação.
 */
test.skip(process.env.E2E_SUPABASE === '1', 'Usa backend simulado')

async function audit(page: Page, label: string) {
  // Animações de entrada (opacidade) geram falso positivo de contraste: espera terminarem.
  await page.waitForTimeout(250)
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    // O canvas de escrita é uma superfície gráfica sem texto (rotulada no contêiner).
    .exclude('[data-testid="canvas-host"] canvas')
    .analyze()
  const summary = results.violations.map((v) => `${label} · ${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  return summary
}

for (const scheme of ['light', 'dark'] as const) {
  test(`telas públicas sem violações (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const found: string[] = []
    for (const path of ['/entrar', '/cadastro', '/recuperar-senha']) {
      await page.goto(path)
      await page.getByRole('heading').first().waitFor()
      found.push(...(await audit(page, path)))
    }
    expect(found).toEqual([])
  })

  test(`telas do app sem violações (${scheme})`, async ({ page }) => {
    test.setTimeout(360_000) // percorre o app inteiro (cada tela também audita as abas de ano/mês)
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    const state = createMockState()
    seedOutlook(state)
    state.tables.planner_settings[0].theme = scheme
    await installMockBackend(page, state)
    await signInMock(page, state)
    await page.addInitScript((t) => localStorage.setItem('my-planner-theme', t), scheme)
    const found: string[] = []
    const visit = async (path: string, ready: () => Promise<unknown>) => {
      await page.goto(path)
      await ready()
      found.push(...(await audit(page, path)))
    }
    await visit('/', () => page.getByRole('heading', { level: 1 }).waitFor())
    await visit('/agenda', () => page.getByRole('radiogroup', { name: 'Visualização' }).waitFor())
    for (const view of ['Dia', 'Semana', 'Mês', 'Lista']) {
      await page.getByRole('radio', { name: view }).click()
      found.push(...(await audit(page, `/agenda (${view})`)))
    }
    await page.getByRole('button', { name: 'Novo evento' }).click()
    await page.getByRole('dialog').waitFor()
    found.push(...(await audit(page, 'formulário de evento')))
    await page.keyboard.press('Escape')

    await visit('/tarefas', () => page.getByLabel('Título da nova tarefa').waitFor())
    await page.getByLabel('Título da nova tarefa').fill('Revisar contrato')
    await page.getByLabel('Título da nova tarefa').press('Enter')
    await page.getByRole('button', { name: /^Revisar contrato/ }).waitFor()
    found.push(...(await audit(page, '/tarefas com item')))
    await page.getByRole('button', { name: /^Revisar contrato/ }).click()
    found.push(...(await audit(page, 'formulário de tarefa')))
    await page.keyboard.press('Escape')

    await visit('/lembretes', () => page.getByRole('heading', { name: 'Lembretes' }).waitFor())
    await visit('/cadernos', () => page.getByRole('heading', { name: 'Cadernos' }).waitFor())
    await page.getByRole('button', { name: 'Novo caderno' }).click()
    found.push(...(await audit(page, 'formulário de caderno')))
    await page.getByRole('dialog').getByLabel('Título').fill('Acessível')
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await page.getByTestId('canvas-host').waitFor()
    found.push(...(await audit(page, 'editor do caderno')))
    await page.getByRole('radio', { name: 'Texto', exact: true }).click()
    found.push(...(await audit(page, 'texto do caderno')))

    await visit('/projetos', () => page.getByRole('heading', { name: 'Projetos e metas' }).waitFor())
    await page.getByRole('button', { name: 'Novo projeto' }).first().click()
    found.push(...(await audit(page, 'formulário de projeto')))
    await page.getByRole('dialog').getByLabel('Nome').fill('Reforma')
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await page.getByRole('heading', { name: 'Reforma' }).waitFor()
    found.push(...(await audit(page, '/projetos com projeto')))
    await page.getByRole('radio', { name: 'Metas' }).click()
    await page.getByRole('button', { name: 'Nova meta' }).first().click()
    found.push(...(await audit(page, 'formulário de meta')))
    await page.getByRole('dialog').getByLabel('Meta', { exact: true }).fill('Ler 12 livros')
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await page.getByRole('heading', { name: 'Ler 12 livros' }).waitFor()
    found.push(...(await audit(page, 'metas com meta')))
    await page.getByRole('radio', { name: 'Hábitos' }).click()
    await page.getByRole('button', { name: 'Novo hábito' }).first().click()
    found.push(...(await audit(page, 'formulário de hábito')))
    await page.getByRole('dialog').getByLabel('Hábito').fill('Meditar')
    await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click()
    await page.getByRole('heading', { name: 'Meditar' }).waitFor()
    await page.getByRole('button', { name: /^Meditar, / }).last().click()
    found.push(...(await audit(page, 'hábitos com registro')))

    await visit('/relatorios', () => page.getByRole('heading', { name: 'Relatórios' }).waitFor())
    await page.getByRole('button', { name: 'Ver tabela' }).first().click()
    found.push(...(await audit(page, 'relatórios com tabela')))
    await visit('/workspaces', () => page.getByRole('heading', { name: 'Workspaces' }).waitFor())
    await visit('/configuracoes', () => page.getByRole('heading', { name: 'Configurações' }).waitFor())
    // Cada cor principal precisa manter o contraste.
    for (const accent of ['Aurora', 'Bordô', 'Rosé', 'Noite', 'Terracota']) {
      await page.getByRole('radio', { name: new RegExp(`^${accent}`) }).click()
      found.push(...(await audit(page, `configurações · tema ${accent}`)))
    }
    await visit('/configuracoes/contas', () => page.getByRole('region', { name: 'Conta Empresa' }).waitFor())
    expect(found).toEqual([])
  })
}
