import { defineConfig, devices } from '@playwright/test'

/**
 * E2E:
 *  - Testes públicos rodam sempre, contra o build de produção (vite preview).
 *  - Testes autenticados (tests/e2e/authenticated.spec.ts) exigem Supabase local:
 *      npx supabase start && E2E_SUPABASE=1 npm run test:e2e
 *    com VITE_SUPABASE_URL/VITE_SUPABASE_PUBLISHABLE_KEY do `supabase status` em .env.local.
 */
const useRealBackend = process.env.E2E_SUPABASE === '1'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // WebKit emulando iPad/iPhone é pesado: mais workers geram falsos timeouts.
  workers: 2,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    // O Service Worker do PWA impede a interceptação de rede do backend simulado no WebKit.
    // Só o teste de funcionamento offline o habilita (test.use em public.spec.ts).
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'ipad-landscape', use: { ...devices['iPad Pro 11 landscape'] } },
    { name: 'ipad-portrait', use: { ...devices['iPad Pro 11'] } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: useRealBackend
      ? 'npm run build -- --mode supabase-local && npm run preview -- --mode supabase-local'
      : 'npm run build -- --mode e2e && npm run preview -- --mode e2e',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
