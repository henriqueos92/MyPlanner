# My Planner

Central de organização pessoal e profissional — **PWA** priorizada para iPad, também para iPhone e desktop.
Instala direto pelo Safari ("Adicionar à Tela de Início"), **sem App Store e sem expiração**.

<p>
  <img src="docs/screenshots/ipad-light.png" width="48%" alt="Cadastro no iPad, tema claro" />
  <img src="docs/screenshots/ipad-dark.png" width="48%" alt="Cadastro no iPad, tema escuro" />
</p>

## Status

| Etapa | Situação |
|---|---|
| 1. Análise e planejamento | ✅ |
| 2. Fundação (design system, auth, workspaces, RLS, base offline, PWA) | ✅ implementada — veja [pendências](docs/limitations.md) |
| 3. Dashboard, agenda, tarefas, lembretes | ⏳ |
| 4. Outlook (Microsoft Graph) | ⏳ |
| 5. Cadernos e canvas | ⏳ |
| 6. Offline completo (reconciliação e conflitos) | ⏳ |

## Stack

React 19 · TypeScript · Vite · Tailwind CSS 4 · Radix UI (padrão shadcn) · Lucide · React Router · Zustand ·
Zod · React Hook Form · Dexie/IndexedDB · Supabase (Postgres, Auth, Edge Functions) · vite-plugin-pwa ·
Vitest · Testing Library · PGlite · Playwright.

## Começando

Requisitos: Node 22+. Opcional, mas recomendado: Docker Desktop (Supabase local).

```bash
npm install
cp .env.example .env.local   # preencha a URL e a chave publicável do Supabase
npm run dev                  # http://localhost:5173
```

### Supabase

Veja [docs/supabase-setup.md](docs/supabase-setup.md) para aplicar as migrations (local ou remoto),
publicar as Edge Functions e configurar URLs de autenticação.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Typecheck + build de produção (com Service Worker) |
| `npm run preview` | Serve o build em `http://localhost:4173` |
| `npm run typecheck` / `npm run lint` | TypeScript / oxlint |
| `npm test` | Testes unitários + testes de banco (RLS) |
| `npm run test:db` | Só os testes de banco (PGlite, sem Docker) |
| `npm run test:e2e` | Playwright em iPad (paisagem/retrato), iPhone e desktop |
| `npm run icons` | Regenera os ícones PNG do PWA a partir do SVG |

## Testes

- **Banco/RLS** (`supabase/tests/database`): as migrations reais rodam num PostgreSQL em WASM (PGlite) com um
  stub mínimo do Auth do Supabase. Cobre isolamento entre usuários, papéis, convites, proteção do owner,
  falsificação de `created_by` e cascata de exclusão de conta.
- **Unitários** (`tests/unit`): outbox e motor de sync (IndexedDB simulado), permissões, schemas, contraste WCAG.
- **E2E** (`tests/e2e`): fluxos públicos rodam sempre (motor WebKit = Safari). Os fluxos autenticados exigem
  Supabase local: `npx supabase start` e `E2E_SUPABASE=1 npm run test:e2e`.

## Instalando no iPad

1. Publique o app em HTTPS (ver [deploy](docs/supabase-setup.md#deploy-do-frontend)).
2. No iPad, abra a URL no **Safari** → Compartilhar → **Adicionar à Tela de Início**.
3. Abra pelo ícone: o app roda em tela cheia, funciona offline e não expira.

## Documentação

- [Arquitetura](docs/architecture.md)
- [Segurança](docs/security.md)
- [Sincronização offline](docs/sync.md)
- [Configuração do Supabase e deploy](docs/supabase-setup.md)
- [Limitações conhecidas e pendências](docs/limitations.md)
