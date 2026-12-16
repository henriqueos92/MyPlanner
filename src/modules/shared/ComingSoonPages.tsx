import { FolderKanban } from 'lucide-react'
import { ModuleComingSoon } from '@/components/shared/ModuleComingSoon'

export function ProjectsComingSoon() {
  return (
    <ModuleComingSoon
      title="Projetos"
      icon={FolderKanban}
      stage="Fase 7"
      description="Projetos, metas e hábitos, com tarefas relacionadas e acompanhamento de progresso."
    />
  )
}
