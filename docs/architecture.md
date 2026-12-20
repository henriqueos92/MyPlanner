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
| `src/modules/calendar` | Agenda: visualizações dia/semana/mês/lista, formulário, recorrência (`lib/`) |
| `src/modules/tasks`, `src/modules/reminders` | Tarefas e lembretes (inclui o agendador de alertas) |
| `src/infrastructure/database/repositories` | `syncedRepository`: escrita local + outbox na mesma transação |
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

## Agenda: datas, fusos e recorrência
- Eventos com horário guardam instantes UTC + o fuso de origem; são exibidos no fuso do dispositivo.
- Eventos de dia inteiro guardam datas "flutuantes" (meia-noite UTC, fim exclusivo) e caem na mesma data em
  qualquer fuso.
- Recorrência em RRULE (compatível com o Outlook na Etapa 4). A expansão acontece no **horário de parede**
  do fuso do evento, preservando o horário local através do horário de verão (testado).
- Editar/excluir uma ocorrência cria uma exceção (`recurrence_parent_id` + `original_start`) e registra a data em
  `recurrence_exdates` da série. Excluir a série exclui as exceções (trigger no banco).

## Lembretes e notificações
- Lembretes de evento (`reminder_minutes`) são calculados a partir das ocorrências, inclusive recorrentes.
- Lembretes avulsos são pessoais (RLS por `created_by`).
- Enquanto o app está aberto, um agendador verifica alertas a cada 30 s: mostra um aviso no app e, com o app em
  segundo plano e permissão concedida, uma notificação do sistema via Service Worker. Itens não vistos ficam em
  "Atrasados" e no Dashboard.

## Integração com o Outlook
```
App (PWA) ──JWT──▶ Edge Functions ──OAuth/Graph──▶ Microsoft
   ▲                    │  tokens AES-GCM (schema private)
   └── pull + Realtime ◀┘  connected_accounts / external_calendars / external_events (RLS)
```
- `supabase/functions/_shared/microsoft/`: núcleo **sem dependência do Deno** (OAuth, PKCE, cliente Graph com retry,
  mapeamento, Delta Query, escrita, webhooks) — testado no Vitest. `runtime.ts` faz a ligação com Supabase/Deno.
- **Delta Query** em `calendarView/delta` (janela de −90 a +365 dias; ocorrências já expandidas). A janela é
  deslocada após 30 dias; 410 (estado expirado) recomeça a sincronização completa; páginas interrompidas por
  tempo são retomadas pelo `next_link` salvo; ao concluir uma sincronização completa, eventos não vistos são
  marcados como excluídos.
- **Webhooks** só disparam o delta (nunca são fonte de verdade); `clientState` conferido em tempo constante.
- **Escrita** (`outlook-write`): idempotente por `operation_id` (recibos no schema privado), `If-Match` com o
  `changeKey` para detectar conflitos (412 → conflito na tela de resolução). No app, a escrita passa pela mesma
  outbox offline (`entityType = outlook_event`).
- **Origens**: cada calendário é uma origem com cor própria. Filtros: todas, só pessoal, só corporativa,
  só My Planner ou seleção personalizada (persistida em `calendar_preferences`). Ocultar ≠ excluir.

## Cadernos e escrita manual (`src/canvas`)
| Arquivo | Papel |
|---|---|
| `types.ts` | Traço, ponto (`x, y, pressão, tempo`), comandos; formato compacto `[x, y, p, t]` |
| `geometry.ts` | Limites, acerto da borracha, laço (point-in-polygon), simplificação RDP |
| `StrokeManager.ts` | Traços da página em memória; aplica comandos; limita a 5000 pontos/traço |
| `CanvasHistory.ts` | Desfazer/refazer com comandos inversos exatos |
| `CanvasRenderer.ts` | Papel e fundos (pautado, quadriculado, pontilhado), `perfect-freehand` com pressão, marca-texto em *multiply*, cache de `Path2D`, *culling* |
| `CanvasEngine.ts` | Pointer Events: Pencil desenha, dedo navega (rejeição da palma), pinça, rolagem/zoom com teclado e mouse, laço, borracha, arrastar seleção, `getCoalescedEvents` |
| `CanvasEditor.tsx` / `CanvasToolbar.tsx` | Ligação com o banco local e ferramentas |

- **Coordenadas lógicas** (página 1000 × 1414): independentes da tela; o canvas usa `devicePixelRatio` (até 3×).
- **Duas camadas**: base (papel, imagens, traços confirmados) e sobreposição (traço em andamento, laço, seleção).
- **Persistência**: o traço é salvo no IndexedDB ao levantar a caneta (nunca a cada movimento) e enviado em
  **lote** (`apply_operations`, até 100 operações por chamada). Desfazer uma exclusão usa `restore` no mesmo
  registro. Traços são registros independentes: escritas simultâneas em dois dispositivos se somam sem conflito.
- **Imagens**: reduzidas no dispositivo (máx. 1600 px), guardadas como `ArrayBuffer` no IndexedDB (o Safari pode
  recusar `Blob`), enviadas ao bucket privado `notebook-media` pela outbox (`media_upload`) e baixadas/cacheadas
  em outros dispositivos.
