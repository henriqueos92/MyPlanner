# My Planner — Relatório de entrega (Etapas 1 a 7)

## Funcionalidades concluídas

| Área | Situação |
|---|---|
| Fundação: React 19 + TypeScript + Vite, design system Sage (claro/escuro), navegação adaptativa, PWA instalável | ✅ |
| Autenticação: cadastro, login, logout, recuperação de senha, sessão persistente, exclusão de conta | ✅ |
| Workspaces: pessoal/profissional/compartilhado, papéis (owner/admin/editor/viewer), convites seguros, transferência | ✅ |
| Dashboard: agenda do dia, próximos compromissos, pendências, atrasos, lembretes, resumo da semana, calendários | ✅ |
| Agenda: dia/semana/mês/lista, recorrência (com horário de verão), dia inteiro, fusos, arrastar e soltar, filtros, busca | ✅ |
| Tarefas: status, prioridade, prazos, responsável, evento, filtros e ordenação | ✅ |
| Lembretes: avulsos, de eventos e recorrentes; adiar; aviso no app + notificação do sistema | ✅ |
| Outlook: várias contas (pessoal/corporativa), OAuth + PKCE, Delta Query, webhooks, escrita autorizada, filtros de origem | ✅ (sem teste real) |
| Cadernos: páginas, texto, imagens, escrita com Apple Pencil (pressão), marca-texto, borracha, laço, desfazer/refazer | ✅ |
| Offline-first: IndexedDB por usuário, outbox, lotes, versionamento otimista, conflitos com escolha, tombstones, várias abas | ✅ |
| Exportação de dados (JSON, sem tokens) | ✅ |

## Testes executados (Etapa 7)

| Suíte | Resultado |
|---|---|
| Banco — migrations reais em PostgreSQL (PGlite) + RLS + auditoria do schema | 86 testes |
| Unitários e componentes (sync, recorrência, canvas, Microsoft, desempenho calibrado) | 134 testes |
| E2E Playwright — iPad paisagem/retrato e iPhone (WebKit) + desktop (Chromium) | 160 cenários (32 pulados: Supabase real/capturas) |
| Acessibilidade — axe-core WCAG 2.1 A/AA, todas as telas, temas claro e escuro | 0 violações |
| Segurança — CSP de produção aplicada em todas as telas | 0 violações |
| Edge Functions — `deno check` | 9/9 |

Os E2E de telas autenticadas usam um **backend Supabase simulado** (somente nos testes). Na execução final, com a
máquina sob carga alta externa (load average > 100), 3 cenários E2E excederam o tempo e passaram ao serem
repetidos isoladamente; os limites de desempenho são calibrados pela velocidade da máquina para não gerar falso alarme. A CI no GitHub
Actions (`.github/workflows/ci.yml`) roda tudo isso em cada PR.

### Revisão de segurança
- Auditoria automática do schema: RLS em todas as tabelas, nenhum privilégio para `anon`, funções
  `SECURITY DEFINER` com `search_path` fixo, RPCs do backend Microsoft só para `service_role`, sem DELETE físico.
- Tokens da Microsoft cifrados (AES-256-GCM) no schema privado; nunca chegam ao navegador.
- Limite de 30 convites por hora por pessoa (migration 005).
- Cabeçalhos de produção (`public/_headers`, `vercel.json`): CSP sem scripts inline, HSTS, `frame-ancestors 'none'`,
  `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- `npm audit --omit=dev`: 0 vulnerabilidades. (Avisos moderados restantes estão em dependências só de build.)

### Acessibilidade
Corrigidos na Etapa 7: contraste do texto secundário sobre superfícies bege (`#5E605A`), texto dos blocos de
evento calculado para o fundo real (nos dois temas), nomes acessíveis que contêm o texto visível, papel da área
de escrita. Testado também com movimento reduzido.

### Desempenho
- Orçamentos automatizados: 2 000 eventos + 100 séries expandidos num mês < 300 ms; 20 000 tarefas filtradas < 150 ms;
  borracha sobre 5 000 traços < 30 ms; página com 1 500 traços: zoom sem travar (pior pausa medida: 132 ms).
- Bibliotecas em chunks estáveis (cache entre versões): código do app ≈ 26 KB gzip; total inicial ≈ 330 KB gzip.

## Problemas e limitações conhecidos
Ver [limitations.md](limitations.md). Principais:
- **Nada foi validado contra um Supabase real** (migrations, Auth, Storage, Realtime, Edge Functions).
- **Integração Outlook não testada com contas reais** (depende do registro no Microsoft Entra).
- Escrita testada com eventos de caneta simulados; validar a sensação num iPad real.
- Limitações de plataforma do iPadOS (sem PencilKit, sem sincronização em segundo plano, push limitado).

## Dependências externas necessárias
1. Projeto Supabase (dev/homologação e produção) — aplicar `supabase/migrations` e publicar as funções.
2. Registro do app no **Microsoft Entra ID** + secrets (`docs/microsoft-entra.md`).
3. Hospedagem HTTPS (Vercel, Netlify ou Cloudflare Pages) com as variáveis `VITE_*`.
4. Opcional: Resend (e-mail de convites), `pg_cron` + `pg_net` (manutenção do Outlook).

## Como executar
```bash
npm install
cp .env.example .env.local   # URL e chave publicável do Supabase
npm run dev
npm test && npm run test:e2e
```

## Próximos passos recomendados
Roteiro passo a passo para testar com contas reais: [TESTE-REAL.md](TESTE-REAL.md).

1. Instalar Docker Desktop (ou criar um projeto Supabase de desenvolvimento) e rodar os E2E autenticados reais
   (`E2E_SUPABASE=1 npm run test:e2e`).
2. Registrar o app no Entra e conectar uma conta pessoal e uma corporativa.
3. Publicar em HTTPS e instalar no iPad pela Tela de Início; validar Pencil, offline e notificações.
4. ~~Fase 7: projetos, metas e hábitos~~ (feito — [docs/planning.md](planning.md)). Ainda em aberto: relatórios.
