import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { EditScope } from '@/services/calendar/eventService'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  action: 'edit' | 'delete'
  onChoose: (scope: EditScope) => void
}

/** Pergunta se a ação vale para uma ocorrência ou para a série inteira. */
export function ScopeDialog({ open, onOpenChange, action, onChoose }: Props) {
  const verb = action === 'edit' ? 'Editar' : 'Excluir'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={`${verb} evento recorrente`} description="Esta ação vale para qual parte da série?">
        <div className="flex flex-col gap-2">
          <Button variant="outline" onClick={() => onChoose('this')}>
            Somente este evento
          </Button>
          <Button variant={action === 'delete' ? 'danger' : 'primary'} onClick={() => onChoose('all')}>
            Todos os eventos da série
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
