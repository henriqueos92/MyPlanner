# Sincronização offline

## Modelo
- **IndexedDB (Dexie)** é o armazenamento operacional local, um banco por usuário.
- **Outbox** (`SyncQueue`): toda escrita local gera uma operação com UUID próprio (`operationId`), que é a
  chave de idempotência no backend.
- **SyncEngine** envia a outbox em ordem de criação; só remove a operação após confirmação (`applied`).

## Estados de uma operação
`pending` → `processing` → removida (aplicada) · `failed` (backoff exponencial 2s…5min, até 8 tentativas) ·
`conflict` (versão divergente; **nunca sobrescreve**). Falhas permanentes e conflitos ficam visíveis e só saem
da fila por decisão do usuário (`retry`/`discard`). Operações interrompidas (app fechado no envio) voltam a `pending`.

## Quando sincroniza
Ao abrir o app, ao reconectar (`online`), ao voltar ao primeiro plano (`visibilitychange`), a cada 60s em uso
e manualmente em Configurações. **Não existe sync em segundo plano no iPadOS.**

## Fluxo de escrita (eventos, tarefas, lembretes e categorias)
1. `syncedRepository` grava no IndexedDB **e** cria a operação na outbox na mesma transação.
2. A interface (via `useLiveQuery`) atualiza na hora; itens pendentes mostram um ícone de nuvem.
3. O `SyncEngine` envia pela RPC `apply_operation` (SECURITY INVOKER: as policies RLS do usuário valem).
4. O servidor grava um **recibo** por `operation_id`: reenvios devolvem o mesmo resultado (idempotência).
5. Atualizações exigem `version = base_version`; se divergir, a resposta é `conflict` com o estado remoto.

**Versões encadeadas:** o registro local guarda a versão esperada após o servidor aplicar a operação
(criação → 1, edição/exclusão → base + 1). Várias edições offline seguidas não geram falso conflito.
A outbox usa `createdAt` estritamente crescente, garantindo a ordem das ações.

## Reconciliação (servidor → dispositivo)
`puller.ts` busca, por tabela, as linhas com `updated_at` a partir do último cursor (com 2 min de margem),
paginando por (`updated_at`, `id`). Tombstones (`deleted_at`) são recebidos para que exclusões feitas em
outro dispositivo não “ressuscitem”. Registros com operações locais pendentes não são sobrescritos e uma
versão remota mais antiga nunca substitui a local. O Realtime só dispara a reconciliação (não é fonte de verdade).

## Lotes e restauração
- Operações consecutivas para o mesmo transporte são enviadas juntas (`apply_operations`, até 100), mantendo a
  ordem e o resultado individual de cada uma (recibo, conflito, rejeição).
- `restore` desfaz uma exclusão lógica sem criar outro registro (ex.: desfazer a borracha).
- Envio de imagens: operação `media_upload` na mesma outbox (retenta com backoff; 409 = já enviada).

## Conflitos
Em **Configurações** aparecem as alterações que precisam de decisão, com a comparação campo a campo:
- **Manter minha versão:** reenvia sobre a versão do servidor (e reencadeia as operações seguintes).
- **Usar versão do servidor:** descarta as pendências daquele registro e aplica o remoto.
- Falhas definitivas (ex.: validação): **Tentar novamente** ou **Descartar alteração** (com confirmação).
Toda decisão é registrada localmente (`conflict-log`).

## Várias abas e reconexão
- **Web Locks** (`my-planner-sync:<userId>`): só uma aba sincroniza por vez; as outras apenas atualizam a tela
  (o IndexedDB é compartilhado e o `useLiveQuery` reage às mudanças de qualquer aba).
- Se outra aba abrir uma versão mais nova do banco local (app atualizado), esta aba fecha a conexão e pede
  para recarregar — sem perder dados.
- **Ao reconectar** (e ao abrir o app), falhas transitórias têm o backoff zerado e são reenviadas na hora;
  falhas definitivas continuam aguardando a decisão do usuário.

## Primeira carga
Num dispositivo novo, um aviso indica que os dados estão sendo preparados para uso offline; ao concluir a
primeira sincronização, o dispositivo passa a funcionar sem internet.

## Exportação
Configurações → Exportar meus dados gera um JSON com o que está sincronizado neste dispositivo (sem tokens;
imagens aparecem como referência ao arquivo).

## Leitura offline
Workspaces, perfil, preferências, membros (para responsáveis) e todo o conteúdo dos workspaces ficam no
IndexedDB. Ao perder acesso a um workspace, seus dados locais são removidos na próxima carga online
(exceto registros com alterações pendentes).
