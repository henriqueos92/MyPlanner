# Projetos, metas e hábitos (Fase 7)

Tela **Projetos e metas** (`/projetos`), com três abas: Projetos, Metas e Hábitos.

## Projetos
- Nome, descrição, status (planejado, em andamento, pausado, concluído, cancelado), cor, início, prazo e responsável.
- O responsável precisa ser membro do workspace (validado no banco).
- Tarefas têm o campo **Projeto**. O progresso do projeto é a fração de tarefas concluídas (canceladas não contam).
- **Ver tarefas** abre `/tarefas?projeto=<id>`, já filtrado; tarefas criadas ali entram no projeto.
- Excluir um projeto não exclui as tarefas: só desfaz o vínculo.

## Metas
- Indicador numérico: valor inicial, atual e alvo, com unidade (livros, kg, R$, %…).
- Funciona para metas que **aumentam** (ler 12 livros) e que **diminuem** (peso de 85 para 78 kg).
- O banco marca `completed_at` sozinho quando o alvo é atingido e desmarca se o valor voltar.
- Botões − / + ajustam o valor com um passo proporcional ao tamanho da meta.
- Pode pertencer a um projeto.

## Hábitos (pessoais)
- Assim como os lembretes, **só quem criou vê** os próprios hábitos e registros, mesmo em workspace compartilhado (RLS).
- Frequência: em dias da semana escolhidos, ou N vezes por semana.
- Um toque marca o dia; tocar de novo desmarca. Há no máximo um registro ativo por hábito e dia (índice único
  parcial). Desmarcar gera tombstone e remarcar restaura o mesmo registro, então a sincronização entre aparelhos não duplica.
- Sequência atual: no diário, um dia obrigatório ainda pendente hoje não quebra a sequência; no semanal, contam as
  semanas com a meta atingida. Também mostra a taxa de cumprimento dos últimos 30 dias.
- Arquivar pausa o hábito sem perder o histórico.

## Tema e capa da agenda
Configurações → Aparência → **Tema**: Terracota (padrão), Aurora, Bordô, Rosé e Noite. Cada tema tem uma capa
(`public/covers/<tema>.webp`, com miniatura `-thumb`) e uma paleta clara e outra escura (`[data-theme]` em
`styles/index.css`). As cores de cada tema têm versão clara e escura, conferidas para WCAG AA (texto sobre a cor e a cor como texto sobre
as superfícies). O axe roda em todas elas no E2E. A escolha é salva no dispositivo, aplicada antes da primeira
pintura (`theme-init.js`) e sincronizada em `planner_settings.accent` (temas antigos viram Terracota).

**Capa ao abrir:** ao abrir o app (uma vez por sessão da aba), a capa do tema aparece em tela cheia; tocar
(ou Enter) abre o planner com a capa girando pela lombada. Com "reduzir movimento" ela só some. Pode ser
desligada em Aparência → "Mostrar a capa ao abrir" (guardado no dispositivo). As capas entram no cache
offline do PWA e a do tema atual é pré-carregada por `theme-init.js`.

## Banco
Migration `20261219090000_projects_goals_habits.sql`: tabelas `planner_projects`, `planner_goals`,
`planner_habits`, `habit_logs` e `planner_tasks.project_id`. Usam o mesmo `apply_operation` (offline, idempotente,
versionado) das demais entidades.

Limitações:
- O progresso da meta é manual; ligar um hábito a uma meta é apenas informativo e não soma valores automaticamente.

## Relatórios (`/relatorios`)
Período por semana, mês, trimestre ou ano, com navegação para períodos anteriores. Tudo é calculado no
aparelho a partir dos dados locais, então funciona offline.
- **Resumo:** tarefas concluídas (e criadas), pontualidade (concluídas até o prazo / concluídas com prazo),
  atrasadas em aberto hoje, horas em compromissos e cumprimento de hábitos.
- **Gráficos:** tarefas concluídas e horas em compromissos por dia (semana/mês), semana (trimestre) ou mês (ano).
  Cada barra mostra o valor ao tocar ou focar pelo teclado, e **Ver tabela** troca o gráfico por uma tabela com
  os mesmos números.
- **Composição:** tarefas concluídas por projeto e por categoria; horas por categoria.
- **Hábitos e metas:** cumprimento de cada hábito no período (até hoje, desde a criação) e progresso das metas.

Regras: horas contam só eventos com horário (dia inteiro não conta). Eventos do Outlook marcados como "Livre"
são ignorados, e eventos recortados nas bordas do período contam só a parte de dentro.

Limitação: os relatórios são do workspace ativo. As horas do Outlook somam todas as contas conectadas.

## Layout de planner (iPad)

- Identidade **papel creme e terracota** (padrão), com outros 4 temas de capa em Configurações → Tema.
  A migration `20261220090000_planner_identity` troca o padrão `sage` (que ninguém escolheu) por `terracotta`.
- **Ícones das seções no topo** (iPad/desktop) e **abas à direita** — anos (anterior/atual/próximo) e JAN–DEZ em
  pastéis — fixas em retrato e paisagem. As abas abrem `/agenda?visao=month&data=AAAA-MM-01` (ou `visao=year`).
  No iPhone ficam a barra inferior e a navegação da própria agenda.
- Agenda: **Dia, Semana, Mês, Ano e Lista**; data e visão ficam no endereço (voltar/avançar funcionam).
- **Página do dia**: na visão Dia, abre (ou cria) a página daquela data no caderno **Diário** do workspace —
  escrita à mão com Apple Pencil, texto e imagens. Um Diário por workspace e uma página por dia (índices únicos);
  ids estáveis evitam duplicar quando dois aparelhos criam a mesma página offline.

## Texto digitado na folha do caderno
No caderno, o modo **Texto** mostra a própria folha (pautas, margem, tinta e imagens) com uma área de
digitação por cima: cada linha ocupa exatamente o espaço entre duas pautas (32 px lógicos), começando
depois da margem. Fontes: **Manuscrita** (Caveat, padrão), **Cursiva** (Dancing Script), **Arial** e
**Serifada** (Georgia); as duas primeiras vêm empacotadas no app e funcionam offline. A fonte é salva por
página em `notebook_pages.text_font` e sincroniza entre aparelhos. No modo **Escrita**, o mesmo texto é
desenhado no canvas sob a tinta (`src/canvas/pageText.ts`), então caneta e teclado convivem na folha.
Limitação: o texto ocupa um bloco único a partir do topo; não é possível posicioná-lo livremente na folha.
