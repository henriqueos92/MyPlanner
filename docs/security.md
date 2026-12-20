# Segurança

## Princípios
- Toda autorização é aplicada **no banco** (RLS + triggers + RPCs). A interface só reflete as regras
  (`services/workspace/permissions.ts`) para habilitar ou desabilitar controles.
- O frontend usa **apenas** a chave publicável. `service_role` existe só nas Edge Functions.
- Nenhum segredo é versionado (`.env*` ignorados, exceto `.env.example` e `.env.e2e` com valores fictícios).

## Banco (migration `20261214190000_foundation.sql`)
- RLS habilitado em `profiles`, `workspaces`, `workspace_members`, `workspace_invitations`, `planner_settings`.
- Privilégios começam do zero (`revoke all … from anon, authenticated`) e concedem só o necessário,
  inclusive **por coluna** nos UPDATEs (ex.: `owner_id`, `created_by`, `deleted_at` e `email` não são editáveis pelo cliente).
- `created_by`/`updated_by` vêm sempre do JWT (trigger), não do payload.
- `private.prevent_workspace_change()` pronto para impedir troca de `workspace_id` nas tabelas de conteúdo (Etapa 3).
- Funções `SECURITY DEFINER` com `search_path = ''`, no schema `private` (não exposto pela API) ou como RPCs
  que validam o papel do chamador.
- Owner: único por workspace (índice parcial), não pode ser removido nem rebaixado; troca só por
  `transfer_workspace_ownership`. Ninguém altera o próprio papel nem concede papel acima do seu.
- Workspace pessoal: um por usuário, criado no cadastro, não pode ser excluído, transferido nem receber membros.

## Conteúdo (migration `20261215090000_organization.sql`)
- `planner_categories`, `planner_events`, `planner_tasks`: leitura para membros; escrita para editor+. Viewer só lê.
- `reminders`: pessoais — só quem criou lê e altera.
- O cliente não apaga fisicamente (sem privilégio DELETE); exclusão = `deleted_at`.
- UPDATE limitado por coluna; `workspace_id` imutável (trigger); categoria, evento, tarefa, série e responsável
  precisam pertencer ao mesmo workspace (trigger `validate_workspace_refs`).
- `apply_operation` é `SECURITY INVOKER`, aceita só colunas de uma lista branca e não permite reutilizar um id de
  outro workspace. `sync_receipts` é visível apenas ao próprio usuário.

## Integração Microsoft (migration `20261216090000_outlook.sql`)
- Escopos mínimos: `Calendars.Read` (ou `Calendars.ReadWrite` por opção do usuário), `User.Read`, `offline_access`.
  Nenhum acesso a e-mail, contatos ou arquivos (há teste garantindo isso).
- `client_secret`, access e refresh tokens **nunca** chegam ao navegador. Tokens ficam em `private.microsoft_tokens`
  cifrados com AES-256-GCM (chave `TOKEN_ENCRYPTION_KEY`; o id da conta é dado associado, impedindo troca de
  tokens entre contas).
- O schema `private` não é exposto pela API; o backend acessa via RPCs `ms_*` executáveis **somente** pelo
  `service_role` (testado: usuários e anon recebem "permission denied").
- OAuth com `state` aleatório de uso único (10 min) + PKCE S256; o caminho de retorno é validado (sem open redirect).
- RLS: cada usuário lê só as próprias contas, calendários e eventos externos; pode alterar apenas nome,
  classificação e cores. Eventos externos só são gravados pelo backend; o dono é herdado da conta (trigger).
- `GraphClient` recusa enviar o token para URLs fora de `graph.microsoft.com/v1.0`.
- Webhook: valida `clientState`; a manutenção agendada exige `CRON_SECRET`.
- Desconectar remove tokens, assinaturas, calendários e eventos importados **daquela** conta (cascata).

## Cadernos e Storage (migration `20261217090000_notebooks.sql`)
- Mesmas regras do conteúdo: membros leem, editor+ escreve, sem DELETE físico, `workspace_id` imutável.
- Página não muda de caderno; traço/imagem não mudam de página; referências validadas no mesmo workspace.
- Bucket `notebook-media` **privado**, limitado a imagens (JPEG, PNG, WebP, GIF) de até 10 MB. Caminho
  `<workspace_id>/<page_id>/<arquivo>`; policies do Storage exigem ser membro (leitura) ou editor (envio/remoção)
  do workspace do caminho. Caminhos inválidos são recusados.

## Convites
- Token aleatório de 256 bits retornado **uma única vez**; o banco guarda só o hash SHA-256.
- Expira em 7 dias, uso único, revogável, e só é aceito pelo **mesmo e-mail** autenticado.
- Novo convite para o mesmo e-mail revoga o anterior.

## Sessão e dados locais
- Auth com PKCE, sessão persistida pelo cliente Supabase (`localStorage`).
- IndexedDB separado por usuário (`my-planner-<userId>`); a troca de conta fecha o banco anterior.
- Logout preserva alterações pendentes do próprio usuário; "Sair e apagar dados deste dispositivo" remove tudo.
- O Service Worker não faz cache de chamadas de API/Auth (apenas arquivos estáticos).
- Redirecionamento pós-login aceita só caminhos internos (`safeNext`), evitando open redirect.

## Exclusão de conta
Edge Function `delete-account`: valida o JWT, recusa se o usuário for owner de workspace com outros membros
e então remove o usuário (cascata apaga perfil, preferências, memberships e workspaces próprios).

## Dependências
`npm audit` aponta 4 avisos moderados em `glob`/`minimatch` usados por `workbox-build` (somente na geração
do Service Worker durante o build; não vão para o navegador). Acompanhar atualização do `vite-plugin-pwa`.
