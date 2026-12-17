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

## Cor principal
Configurações → Aparência → **Cor principal**: Sálvia (padrão), Azul névoa, Lavanda, Terracota, Areia e Rosé.
Cada cor tem uma versão clara e uma escura, conferidas para WCAG AA (texto sobre a cor e a cor como texto sobre
as superfícies). O axe roda em todas elas no E2E. A escolha é salva no dispositivo, aplicada antes da primeira
pintura (`theme-init.js`) e sincronizada em `planner_settings.accent`.

## Banco
Migration `20261219090000_projects_goals_habits.sql`: tabelas `planner_projects`, `planner_goals`,
`planner_habits`, `habit_logs` e `planner_tasks.project_id`. Usam o mesmo `apply_operation` (offline, idempotente,
versionado) das demais entidades.

Limitações:
- Ainda **não há relatórios** (gráficos por período).
- O progresso da meta é manual; ligar um hábito a uma meta é apenas informativo e não soma valores automaticamente.
