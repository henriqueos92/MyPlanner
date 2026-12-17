# Configuração do Supabase e deploy

## Opção A — Supabase local (recomendado para desenvolvimento)
Requer Docker Desktop (ou OrbStack).

```bash
npx supabase start          # sobe Postgres, Auth, Studio e Edge Runtime e aplica as migrations
npx supabase status         # copie API URL e a chave publicável para .env.local
npx supabase functions serve --env-file supabase/functions/.env
```

E-mails de confirmação e recuperação ficam visíveis no Mailpit (URL exibida pelo `status`).

Para rodar o app contra o Supabase local sem mexer no `.env.local` (que aponta para o projeto online):
```bash
npm run dev -- --mode supabase-local       # usa .env.supabase-local (valores públicos de demonstração do CLI)
E2E_SUPABASE=1 npx playwright test authenticated real-sync   # testes contra o Supabase local
```
O `real-sync` cria dados de todos os tipos num navegador, confere no Postgres (RLS, triggers, Storage)
e verifica que chegam a um segundo navegador com a mesma conta.

## Opção B — Projeto remoto
```bash
npx supabase login                         # abre o navegador
npx supabase link --project-ref <ref>      # pede a senha do banco
npx supabase db push                       # aplica supabase/migrations
npx supabase functions deploy invite-member
npx supabase functions deploy delete-account
npx supabase secrets set APP_URL=https://seu-dominio ALLOWED_ORIGINS=https://seu-dominio
# opcional, e-mail de convite: RESEND_API_KEY=… INVITE_FROM_EMAIL="My Planner <convites@seu-dominio>"
```

No painel: **Authentication → URL Configuration**
- Site URL: `https://seu-dominio`
- Redirect URLs: `https://seu-dominio/**` e `http://localhost:5173/**`

Recomendado criar projetos separados para **desenvolvimento/homologação** e **produção**.

## Outlook
Veja [microsoft-entra.md](microsoft-entra.md) para registrar o app, definir as secrets, publicar as funções e
agendar a manutenção.

## Variáveis do frontend (`.env.local`)
| Variável | Descrição |
|---|---|
| `VITE_SUPABASE_URL` | URL do projeto |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave publicável/anon (pública, protegida por RLS) |
| `VITE_APP_URL` | URL pública do app (links de convite) |

## Deploy do frontend
Qualquer hospedagem estática com HTTPS e fallback SPA (todas as rotas → `index.html`):
Vercel, Netlify ou Cloudflare Pages. Build: `npm run build`, diretório `dist`. Configure as mesmas variáveis `VITE_*`.

## Regenerar tipos do banco
```bash
npx supabase gen types typescript --linked > src/infrastructure/supabase/database.types.ts
```
(Os tipos atuais foram escritos à mão espelhando a migration; ao regenerar, mantenha os aliases exportados.)
