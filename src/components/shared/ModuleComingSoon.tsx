import type { LucideIcon } from 'lucide-react'
import { PageHeader } from './PageHeader'
import { EmptyState } from '@/components/ui/states'
import { Card } from '@/components/ui/card'

interface Props {
  title: string
  icon: LucideIcon
  stage: string
  description: string
}

/** Estado honesto para módulos ainda não implementados (sem botões falsos). */
export function ModuleComingSoon({ title, icon, stage, description }: Props) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} />
      <Card>
        <EmptyState icon={icon} title={`${title} chega na ${stage}`} description={description} />
      </Card>
    </div>
  )
}
