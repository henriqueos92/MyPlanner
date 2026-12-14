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

## Estado atual (Etapa 2)
A infraestrutura (banco local, outbox, engine, status, testes) está pronta. Workspaces, perfil e preferências
ficam em cache para leitura offline; operações de membros/convites exigem conexão (dependem do servidor).
Os transportes por entidade e a RPC `apply_operation` (com tabela de recibos e checagem de `base_version`)
entram na Etapa 3, junto com as primeiras tabelas de conteúdo (eventos e tarefas).
