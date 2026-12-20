# Agendas por link (.ics) — somente leitura

Forma simples de trazer reuniões, aniversários e feriados do Outlook (ou do Google Agenda e do iCloud)
para o My Planner **sem** registrar app no Microsoft Entra.

## Para o usuário

1. No Outlook na web (outlook.office.com para a conta da empresa, outlook.live.com para a pessoal):
   **Configurações → Calendário → Calendários compartilhados → Publicar um calendário**.
2. Escolha o calendário e **Pode exibir todos os detalhes** → **Publicar**. Copie o link **ICS**.
3. No planner: **Configurações → Contas conectadas → Outlook pessoal/corporativo**, cole o link e toque em
   **Conectar calendário**. Repita para cada conta (pessoal e corporativa).

Se a opção "Publicar um calendário" não aparecer na conta da empresa, o TI desativou a publicação.

## Como funciona

- Função `ics-connect` (Edge Function): valida o link (só `https`/`webcal` de Outlook, Google e iCloud;
  redirecionamentos revalidados), baixa o arquivo, lê com `ical.js` (fusos do Windows via VTIMEZONE,
  recorrências com EXDATE e exceções) e grava as ocorrências de **60 dias para trás a 13 meses para frente**
  em `external_events`, como a integração oficial.
- O link **dá acesso à agenda**: fica cifrado (AES-GCM, `TOKEN_ENCRYPTION_KEY`) em `private.ics_feeds`,
  acessível só pelo backend (RPCs `ics_feed_*` restritas ao `service_role`). Nunca volta ao navegador.
- Atualização: ao abrir o app e a cada 15 minutos de uso (`outlook-sync`, com ETag/Last-Modified), gravando
  só o que mudou. Eventos removidos no Outlook somem do planner.
- Somente leitura por natureza: nada criado no planner é enviado ao Outlook.

## Limitações (honestas)

- O Outlook atualiza o calendário publicado com atraso (minutos a algumas horas).
- O calendário de aniversários do Outlook nem sempre pode ser publicado; publique-o separadamente se aparecer.
- Participantes e link "abrir no Outlook" não vêm no arquivo publicado (o link do Teams é lido da descrição).
- Para revogar o acesso, desfaça a publicação no Outlook e desconecte a agenda no planner.

## Publicação no servidor

Migrations `20261220090000_planner_identity` e `20261220100000_ics_feeds`, secret `TOKEN_ENCRYPTION_KEY`
e as funções `ics-connect`, `outlook-sync` e `outlook-disconnect` (`scripts/configurar-supabase.sh` faz tudo).
O login oficial da Microsoft só aparece no app com `VITE_OUTLOOK_OAUTH=on`.
