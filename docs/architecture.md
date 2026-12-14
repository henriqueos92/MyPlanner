# Arquitetura

```
┌──────────────── PWA (React + TS + Vite) ────────────────┐
│ UI: components/ + modules/*/pages (sem acesso a dados)   │
│   ↓ hooks e stores (Zustand)                             │
│ services/  regras de negócio, validação (Zod)            │
│   ↓                                                      │
│ repositories ─► Dexie/IndexedDB (1 banco por usuário)    │
│   ↓                 ↓                                    │
│ infrastructure/supabase    infrastructure/sync           │
│ (cliente, tipos, erros)    (outbox, engine, status)      │
└──────────────────────────────────────────────────────────┘
            │                                  │
   Supabase: Postgres + RLS, Auth,     Edge Functions (Deno):
   RPCs SECURITY DEFINER               invite-member, delete-account
```

## Camadas

| Pasta | Responsabilidade |
|---|---|
| `src/app` | Rotas (code splitting por página), layouts, providers |
| `src/components/ui` | Design system (botões, campos, diálogos, menus, estados) |
| `src/components/navigation` | Sidebar (iPad/desktop), barra inferior (iPhone), troca de workspace, indicador de sync |
| `src/modules/*` | Telas por domínio (auth, dashboard, workspaces, settings) |
| `src/services/*` | Casos de uso. **Únicos** pontos que falam com o Supabase |
| `src/stores` | Estado global (sessão, workspace ativo, tema) |
| `src/infrastructure/supabase` | Cliente, tipos do banco, tradução de erros |
| `src/infrastructure/database` | Banco local Dexie, isolado por usuário |
| `src/infrastructure/sync` | Outbox, SyncEngine, status, runtime (eventos de rede/foco/intervalo) |
| `src/schemas` | Schemas Zod dos formulários |
| `supabase/migrations` | Migrations versionadas (nunca editar uma já aplicada) |
| `supabase/functions` | Edge Functions |
| `supabase/tests/database` | Testes de RLS com PGlite |

## Responsividade

| Largura | Navegação |
|---|---|
| < 768px (iPhone) | Cabeçalho com troca de workspace + barra inferior (4 atalhos + "Mais") |
| 768–1023px (iPad retrato) | Sidebar compacta só com ícones |
| ≥ 1024px (iPad paisagem/desktop) | Sidebar completa com rótulos |

Alvos de toque ≥ 44px; `viewport-fit=cover` com margens de área segura; inputs com 16px no iPhone
(evita zoom automático do Safari).

## Design system

Tokens em `src/styles/index.css` (Calm & Neutral · Sage Edition), mapeados para utilitários Tailwind
(`bg-surface`, `text-fg-muted`, `bg-primary`…). Tema claro/escuro/sistema por classe `.dark`, aplicado antes
da primeira pintura.

**Ajuste de acessibilidade:** o "Text Secondary" `#85877F` tem contraste 3,6:1 sobre o fundo (abaixo do
WCAG AA para texto). Para texto usamos `#6B6D66` (≥ 4,5:1). O valor original continua disponível como
`--text-tertiary` para elementos não textuais. Os pares de contraste são verificados em `tests/unit/domain.test.ts`.
