# Roteiro de teste com contas reais

> **Situação (17/12/2026):** projeto online `MyPlanner` com as 6 migrations aplicadas e as funções
> `invite-member` e `delete-account` publicadas, com `APP_URL=http://localhost:5173`. Faltam a publicação
> na Vercel, o registro no Entra e as funções do Outlook.

Ordem recomendada. Senhas, chaves e segredos são digitados **por você**, no painel ou no seu terminal.
Nenhum deles vai para o repositório.

## 1. Publicar o app em HTTPS (Vercel) — ~10 min
Necessário para instalar no iPad (Service Worker e "Adicionar à Tela de Início" exigem HTTPS).

1. <https://vercel.com> → entrar com o GitHub → **Add New → Project** → importar `henriqueos92/MyPlanner`.
2. Framework: **Vite** (detectado). Build `npm run build`, saída `dist` (já em `vercel.json`).
3. **Environment Variables**:
   - `VITE_SUPABASE_URL` = `https://jxncdjwshclzvsiwpfhy.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = chave *publishable/anon* (Supabase → Project Settings → API Keys).
     **Nunca** a `service_role`/secret.
   - `VITE_APP_URL` = a URL que a Vercel der (ex.: `https://my-planner-xxxx.vercel.app`)
4. Enquanto os PRs não forem mesclados na `main`: **Settings → Git → Production Branch** = `feat/fase-7-evolucao`
   (depois volte para `main`).
5. Deploy. Anote a URL — ela é o `APP_URL` dos próximos passos.

## 2. Registrar o app no Microsoft Entra — ~10 min (só para o Outlook)
Siga [microsoft-entra.md](microsoft-entra.md), passos 1 a 3. Pontos que mais dão erro:
- **Supported account types:** *Accounts in any organizational directory and personal Microsoft accounts*.
- **Redirect URI (Web):** `https://jxncdjwshclzvsiwpfhy.supabase.co/functions/v1/microsoft-callback`
- Anote o **Application (client) ID** e o **Value** do client secret (aparece uma única vez).
- Conta **corporativa**: se a empresa bloquear consentimento de usuário, o login mostra "precisa de aprovação
  do administrador". Isso é política do tenant — só o TI libera (Grant admin consent). A conta pessoal
  funciona sem isso.

## 3. Configurar o Supabase — ~5 min
No terminal, na pasta do projeto:
```bash
npx supabase login
bash scripts/configurar-supabase.sh
```
O script vincula o projeto (pede a senha do banco), aplica as migrations, pede `APP_URL`, `MS_CLIENT_ID` e
`MS_CLIENT_SECRET` (oculto), gera a chave de criptografia dos tokens e publica as 9 Edge Functions.
No fim ele mostra o que falta no painel:
- **Authentication → URL Configuration:** Site URL = `APP_URL`; Redirect URLs = `APP_URL/**` e `http://localhost:5173/**`.
- SQL do agendamento que renova os webhooks do Outlook (opcional — sem ele, sincroniza ao abrir o app e a cada 15 min).

## 4. O que testar
| Área | Teste |
|---|---|
| Conta | Cadastro com e-mail pessoal, confirmação, login, "esqueci a senha" |
| iPad | Safari → Compartilhar → **Adicionar à Tela de Início**; abrir pelo ícone |
| Offline | Modo avião: criar tarefa/evento/anotação → reconectar → conferir em outro aparelho |
| Pencil | Caderno → escrever com o Pencil, apoiar a mão (não deve riscar), pinça com dois dedos |
| Workspace | Criar workspace compartilhado e convidar o e-mail corporativo; aceitar no outro aparelho |
| Outlook pessoal | Configurações → Contas → Conectar → calendários aparecem na Agenda |
| Outlook corporativo | Idem, com a conta da empresa; filtro de origem Pessoal/Trabalho |
| Escrita no Outlook | Ativar "Permitir criar e editar eventos", criar evento → aparece no Outlook |
| Lembretes | Permitir notificações no app instalado (iPadOS 16.4+) |

Se algo falhar, anote a tela e a mensagem (ou o horário) — os logs das funções ficam em
Supabase → Edge Functions → *função* → Logs.
