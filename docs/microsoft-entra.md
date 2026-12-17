# Configuração do Microsoft Entra ID (Outlook)

O My Planner usa a **Microsoft Identity Platform** (OAuth 2.0 Authorization Code + PKCE, cliente confidencial)
e a **Microsoft Graph v1.0**, com acesso **somente a calendários**.

## 1. Registrar o aplicativo
1. Acesse <https://entra.microsoft.com> → **Identity → Applications → App registrations → New registration**.
2. **Name:** `My Planner`.
3. **Supported account types:** *Accounts in any organizational directory and personal Microsoft accounts*
   (necessário para conectar Outlook pessoal **e** corporativo).
4. **Redirect URI:** plataforma **Web**:
   - Produção: `https://<SEU-PROJETO>.supabase.co/functions/v1/microsoft-callback`
   - Local: `http://127.0.0.1:54321/functions/v1/microsoft-callback`
5. Registre. Anote o **Application (client) ID** → `MS_CLIENT_ID`.

## 2. Segredo do cliente
**Certificates & secrets → New client secret** (validade de até 24 meses; agende a renovação).
Copie o **Value** → `MS_CLIENT_SECRET`. Ele só fica no servidor (secrets das Edge Functions).

## 3. Permissões (Microsoft Graph, *Delegated*)
**API permissions → Add a permission → Microsoft Graph → Delegated permissions:**

| Permissão | Para quê |
|---|---|
| `offline_access` | Renovar o acesso sem pedir login a cada hora |
| `openid`, `profile`, `email`, `User.Read` | Identificar a conta conectada |
| `Calendars.Read` | Ler calendários e eventos (reuniões, aniversários, feriados) |

**Não** adicione `Calendars.ReadWrite`, nem permissões de e-mail (`Mail.*`), contatos ou arquivos.

### Somente leitura (padrão)
O My Planner **só lê** o Outlook: nada criado no planner é enviado aos calendários reais. Isso é garantido em
três camadas:
1. **Microsoft:** o app registrado só tem `Calendars.Read`, então a Microsoft recusaria qualquer escrita.
2. **Servidor:** `microsoft-auth` nunca pede escrita e `outlook-write` recusa tudo, a menos que a secret
   `OUTLOOK_ALLOW_WRITE=on` seja definida (não defina).
3. **App:** sem `VITE_OUTLOOK_ALLOW_WRITE=on`, a tela não oferece o Outlook como destino nem permite editar ou
   excluir eventos vindos dele.

Por padrão, todos os calendários da própria conta são exibidos (principal, aniversários, feriados). Os
calendários compartilhados por outras pessoas começam desmarcados e podem ser ligados em
Configurações → Contas conectadas.

### Contas corporativas
Muitas organizações bloqueiam o consentimento do usuário para apps externos. Nesse caso o app mostra
"sua organização exige aprovação de um administrador". O administrador do tenant deve conceder consentimento
(**Enterprise applications → My Planner → Permissions → Grant admin consent**) ou permitir o consentimento
do usuário para essas permissões de baixo risco.

## 4. Secrets das Edge Functions
```bash
npx supabase secrets set \
  MS_CLIENT_ID=<client-id> \
  MS_CLIENT_SECRET=<client-secret> \
  MS_TENANT=common \
  TOKEN_ENCRYPTION_KEY=$(openssl rand -base64 32) \
  CRON_SECRET=$(openssl rand -hex 32) \
  APP_URL=https://<seu-app> \
  ALLOWED_ORIGINS=https://<seu-app> \
  OUTLOOK_WEBHOOKS=on
```
> Guarde a `TOKEN_ENCRYPTION_KEY`: trocá-la invalida os tokens já salvos (as contas precisarão reconectar).

## 5. Publicar as funções
```bash
npx supabase functions deploy microsoft-auth
npx supabase functions deploy outlook-sync
npx supabase functions deploy outlook-write
npx supabase functions deploy outlook-disconnect
npx supabase functions deploy microsoft-callback --no-verify-jwt
npx supabase functions deploy outlook-webhook --no-verify-jwt
npx supabase functions deploy outlook-maintenance --no-verify-jwt
```

## 6. Manutenção agendada (renovação de webhooks)
As assinaturas de notificação do Outlook expiram em cerca de 3 dias. Agende a função de manutenção
(SQL Editor do Supabase, com as extensões `pg_cron` e `pg_net` habilitadas):

```sql
select cron.schedule(
  'outlook-maintenance',
  '0 */6 * * *',
  $$ select net.http_post(
       url := 'https://<SEU-PROJETO>.supabase.co/functions/v1/outlook-maintenance',
       headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET>')
     ) $$
);
```
Sem webhooks (`OUTLOOK_WEBHOOKS` diferente de `on`), a sincronização acontece ao abrir o app, ao reconectar,
a cada 15 minutos de uso e pela tarefa agendada.

## Fluxo resumido
```
App ──POST microsoft-auth──▶ URL de login (state + PKCE salvos no schema privado)
Usuário ─▶ login.microsoftonline.com ─▶ microsoft-callback (troca o código, cifra os tokens,
           lista calendários, 1ª sincronização) ─▶ volta para /configuracoes/contas
App ──outlook-sync / Realtime──▶ external_events (RLS: só o dono lê)
```
