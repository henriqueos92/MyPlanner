import { useSearchParams } from 'react-router'
import { PageHeader } from '@/components/shared/PageHeader'
import { Segmented } from '@/components/ui/segmented'
import { permissions } from '@/services/workspace/permissions'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { GoalsView } from './GoalsView'
import { HabitsView } from './HabitsView'
import { ProjectsView } from './ProjectsView'

type Tab = 'projetos' | 'metas' | 'habitos'
const TABS: { value: Tab; label: string }[] = [
  { value: 'projetos', label: 'Projetos' },
  { value: 'metas', label: 'Metas' },
  { value: 'habitos', label: 'Hábitos' },
]

export function PlanningPage() {
  const workspace = useActiveWorkspace()
  const [params, setParams] = useSearchParams()
  const raw = params.get('aba')
  const tab: Tab = raw === 'metas' || raw === 'habitos' ? raw : 'projetos'
  if (!workspace) return null
  const canEdit = permissions.canEditContent(workspace.role)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Projetos e metas" description={workspace.name} />
      <Segmented label="Seção" className="w-full max-w-md" value={tab} onChange={(v) => setParams(v === 'projetos' ? {} : { aba: v }, { replace: true })} options={TABS} />
      {tab === 'projetos' && <ProjectsView workspaceId={workspace.id} canEdit={canEdit} />}
      {tab === 'metas' && <GoalsView workspaceId={workspace.id} canEdit={canEdit} />}
      {tab === 'habitos' && <HabitsView workspaceId={workspace.id} />}
    </div>
  )
}
