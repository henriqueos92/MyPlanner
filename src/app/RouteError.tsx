import { AlertTriangle } from 'lucide-react'
import { useRouteError } from 'react-router'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/states'

/** Erro inesperado numa tela: mensagem amigável sem perder os dados locais. */
export function RouteError() {
  const error = useRouteError()
  const chunkError = error instanceof Error && /dynamically imported module|Importing a module script failed/i.test(error.message)
  console.error(error)
  return (
    <EmptyState
      icon={AlertTriangle}
      title={chunkError ? 'Nova versão disponível' : 'Algo deu errado nesta tela'}
      description={
        chunkError
          ? 'O app foi atualizado. Recarregue para continuar.'
          : 'Seus dados continuam salvos neste dispositivo. Recarregue a página; se o erro persistir, nos informe.'
      }
      action={<Button onClick={() => window.location.reload()}>Recarregar</Button>}
    />
  )
}
