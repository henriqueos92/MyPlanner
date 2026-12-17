# Limitações conhecidas e pendências

## Pendências da Etapa 2
- **Migrations ainda não aplicadas a nenhum Supabase real.** Os testes de RLS rodam em PGlite (Postgres real em
  WASM) com stub do Auth — fiel ao SQL, mas não ao ambiente Supabase completo. Validar com `supabase start`
  ou num projeto de desenvolvimento.
- **E2E autenticados não executados** (exigem Supabase local): cadastro, login/logout, persistência após reload,
  criação de workspace e aceite de convite estão escritos em `tests/e2e/authenticated.spec.ts`.
- **Edge Functions não executadas** (exigem Supabase CLI + Docker ou deploy).
- **Envio de e-mail de convite** só funciona com Resend configurado; sem isso o app mostra o link para copiar.
- Tipos do banco escritos à mão (regenerar com o CLI após o primeiro `db push`).
- Bundle principal ~293 KB gzip (React, Supabase Auth, Router, Zod, Dexie); otimizar na Etapa 7.

## Pendências da Etapa 3
- **Migration `20261215090000_organization.sql` não aplicada a um Supabase real** (validada em PGlite, 50 testes).
- **Realtime não validado** contra um servidor real (é só gatilho; a reconciliação periódica cobre a falta).
- Os E2E de agenda/tarefas/lembretes/offline usam um backend **simulado**; repetir contra o Supabase local.
- Arrastar e soltar: apenas nas visualizações de dia e semana e para eventos não recorrentes (sem redimensionar).
  Para recorrentes, use "Editar".
- Edição de séries: "somente este evento" e "todos os eventos"; "este e os seguintes" ainda não.
- Busca da agenda limitada ao período exibido.
- Notificações só disparam com o app aberto (sem push do servidor); alertas perdidos aparecem como atrasados.
- Responsáveis de tarefas: a lista de membros fica em cache para uso offline após o primeiro carregamento online.

## Pendências da Etapa 4
- **Não testado contra a Microsoft real**: requer o registro no Entra e as secrets (ver `docs/microsoft-entra.md`).
  O núcleo (OAuth, Graph, delta, escrita, webhooks) tem testes com respostas simuladas; as Edge Functions
  passam na checagem de tipos do Deno, mas não foram executadas.
- Eventos de dia inteiro vindos do Outlook são arredondados para a data mais próxima (correto para fusos entre
  −12h e +12h; validar com contas reais em fusos extremos).
- Edição de **séries** do Outlook: título, local, descrição e horário. Mudar a regra de repetição de uma série
  existente deve ser feito no Outlook.
- Participantes são exibidos, mas não editados; convites/respostas a reuniões continuam no Outlook.
- No iPad com o app instalado, o login da Microsoft pode abrir numa janela do Safari; após concluir, volte ao app
  (a tela de contas atualiza sozinha ao retomar o foco).
- A Microsoft não oferece revogação de token por API para contas pessoais: ao desconectar, os tokens são apagados
  do servidor; para remover o consentimento, use account.microsoft.com ou myapps.microsoft.com.

## Pendências da Etapa 5
- Migration `20261217090000_notebooks.sql` e o bucket ainda não aplicados num Supabase real (validados em PGlite).
- **Borracha por traço inteiro** (não apaga parte de um traço).
- Imagens: inserir, mover (Seleção) e excluir com o traço/página; ainda sem redimensionar ou girar.
- Seleção: mover e apagar; ainda sem trocar a cor ou copiar/colar.
- Texto da página é texto simples (sem formatação rica); a busca não reconhece a escrita à mão (sem OCR).
- Snapshots (miniaturas) de páginas complexas não foram implementados; a renderização usa cache de contornos e
  descarta o que está fora da tela.
- Pressão do Apple Pencil vem de `PointerEvent.pressure`; inclinação, toque duplo na caneta e predição de traço
  do PencilKit não estão disponíveis na web.
- Testado com eventos de caneta simulados no WebKit; validar a sensação de escrita num iPad real.

## Pendências da Etapa 6
- Os cenários de dois dispositivos, conflito e reconexão foram validados com backend **simulado** e o WebKit
  do Playwright; falta repetir com Supabase real e com um iPad e um iPhone de verdade.
- A exportação inclui os dados e a referência das imagens, não os arquivos de imagem; ainda não há importação.
- Sem sincronização em segundo plano (Background Sync não existe no iPadOS/Safari).

## Observações da Etapa 7
- E2E com WebKit são sensíveis à carga da máquina: use 2 workers (padrão) e rode isolado o que exceder o tempo.
- Os limites de desempenho são calibrados pela máquina; meça no iPad real para números absolutos.

## Limitações de plataforma (iPadOS/Safari)
- PWA não acessa PencilKit; a escrita usará Pointer Events (pressão e inclinação são suportadas).
- Sem sincronização em segundo plano; o app sincroniza ao abrir, ao reconectar e durante o uso.
- Web Push só no iPadOS/iOS 16.4+ e com o app instalado na Tela de Início; não é garantido — lembretes também
  aparecerão dentro do app.
- Dados offline são mais duráveis com o app instalado (o Safari pode limpar dados de sites não instalados).
