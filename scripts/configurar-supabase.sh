#!/usr/bin/env bash
# =============================================================================
# My Planner — configura um projeto Supabase REMOTO para testes reais.
# Rode no SEU terminal: os segredos são digitados aqui e vão direto para as
# secrets das Edge Functions (nada é salvo no repositório).
#
#   bash scripts/configurar-supabase.sh
#
# Antes: `npx supabase login` (abre o navegador) e o registro no Entra
# (docs/microsoft-entra.md) se for testar o Outlook.
# =============================================================================
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT_REF="${PROJECT_REF:-jxncdjwshclzvsiwpfhy}"
SB="npx --yes supabase@latest"

echo "▶ Projeto: $PROJECT_REF"
if ! $SB projects list >/dev/null 2>&1; then
  echo "✖ Faça login antes: npx supabase login"; exit 1
fi

echo "▶ Vinculando (vai pedir a senha do banco — Project Settings → Database)"
$SB link --project-ref "$PROJECT_REF"

echo "▶ Migrations pendentes:"
$SB migration list || true
read -r -p "Aplicar as migrations agora? [s/N] " ok
[[ "$ok" =~ ^[sS]$ ]] && $SB db push

read -r -p "URL pública do app (ex.: https://my-planner.vercel.app): " APP_URL
APP_URL="${APP_URL%/}"
ORIGINS="$APP_URL,http://localhost:5173,http://localhost:4173"

ARGS=(APP_URL="$APP_URL" ALLOWED_ORIGINS="$ORIGINS")

# Chave que cifra links de calendário (.ics) e tokens da Microsoft. Gerada aqui, nunca exibida.
if $SB secrets list 2>/dev/null | grep -q TOKEN_ENCRYPTION_KEY; then
  echo "  TOKEN_ENCRYPTION_KEY já existe — mantida (trocar invalidaria as agendas conectadas)."
else
  ARGS+=(TOKEN_ENCRYPTION_KEY="$(openssl rand -base64 32)")
fi

read -r -p "Configurar também o login oficial da Microsoft (exige registro no Entra)? [s/N] " ms
if [[ "$ms" =~ ^[sS]$ ]]; then
  read -r -p "MS_CLIENT_ID (Application ID do Entra): " MS_CLIENT_ID
  read -r -s -p "MS_CLIENT_SECRET (Value do segredo, não aparece ao digitar): " MS_CLIENT_SECRET; echo
  CRON_SECRET="$(openssl rand -hex 32)"
  ARGS+=(MS_CLIENT_ID="$MS_CLIENT_ID" MS_CLIENT_SECRET="$MS_CLIENT_SECRET" MS_TENANT=common CRON_SECRET="$CRON_SECRET" OUTLOOK_WEBHOOKS=on)
fi

echo "▶ Gravando secrets das Edge Functions"
$SB secrets set "${ARGS[@]}" >/dev/null

echo "▶ Publicando Edge Functions"
for f in invite-member delete-account ics-connect outlook-sync outlook-disconnect microsoft-auth outlook-write; do
  $SB functions deploy "$f" --use-api
done
for f in microsoft-callback outlook-webhook outlook-maintenance; do
  $SB functions deploy "$f" --no-verify-jwt --use-api
done

cat <<MSG

✔ Pronto.

Falta no painel do Supabase (Authentication → URL Configuration):
  Site URL:       $APP_URL
  Redirect URLs:  $APP_URL/**   e   http://localhost:5173/**

MSG
if [[ -n "${CRON_SECRET:-}" ]]; then
cat <<SQL
Renovação dos webhooks do Outlook — rode no SQL Editor (Database → Extensions: habilite pg_cron e pg_net):

select cron.schedule('outlook-maintenance', '0 */6 * * *', \$\$
  select net.http_post(
    url := 'https://$PROJECT_REF.supabase.co/functions/v1/outlook-maintenance',
    headers := jsonb_build_object('x-cron-secret', '$CRON_SECRET')
  ) \$\$);

SQL
fi
