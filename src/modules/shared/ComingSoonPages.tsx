import { FolderKanban, NotebookPen } from 'lucide-react'
import { ModuleComingSoon } from '@/components/shared/ModuleComingSoon'

export function NotebooksComingSoon() {
  return (
    <ModuleComingSoon
      title="Cadernos"
      icon={NotebookPen}
      stage="Etapa 5"
      description="Cadernos digitais com páginas, texto, imagens e escrita à mão com Apple Pencil."
    />
  )
}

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
