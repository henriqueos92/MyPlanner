import { Bell, CalendarDays, CheckSquare, FolderKanban, NotebookPen } from 'lucide-react'
import { ModuleComingSoon } from '@/components/shared/ModuleComingSoon'

export function AgendaComingSoon() {
  return (
    <ModuleComingSoon
      title="Agenda"
      icon={CalendarDays}
      stage="Etapa 3"
      description="Calendário com visualizações de dia, semana, mês e lista, eventos recorrentes e filtros por origem. A integração com o Outlook vem na Etapa 4."
    />
  )
}

export function TasksComingSoon() {
  return (
    <ModuleComingSoon
      title="Tarefas"
      icon={CheckSquare}
      stage="Etapa 3"
      description="Tarefas com status, prioridade, prazos, responsáveis e vínculo com eventos e projetos."
    />
  )
}

export function RemindersComingSoon() {
  return (
    <ModuleComingSoon
      title="Lembretes"
      icon={Bell}
      stage="Etapa 3"
      description="Lembretes avulsos ou ligados a eventos, com notificações quando o dispositivo permitir."
    />
  )
}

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
