import { CalendarDays, CheckSquare, NotebookPen } from 'lucide-react'
import { Outlet } from 'react-router'
import { LogoMark } from '@/components/navigation/Logo'

const highlights = [
  { icon: CalendarDays, text: 'Suas agendas pessoais e corporativas em um só lugar.' },
  { icon: CheckSquare, text: 'Tarefas, lembretes e projetos organizados por workspace.' },
  { icon: NotebookPen, text: 'Cadernos digitais com escrita à mão no iPad.' },
]

export function AuthLayout() {
  return (
    <div className="flex min-h-dvh pl-safe pr-safe">
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden bg-[#536B5B] p-10 dark:bg-[#303A33] text-[#F7F6F2] lg:flex">
        <div className="flex items-center gap-3">
          <LogoMark className="size-10 [&_rect:first-child]:fill-[#46594C]" />
          <span className="text-lg font-semibold tracking-tight">My Planner</span>
        </div>
        <div className="flex flex-col gap-8">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight">
            Sua rotina, com calma
            <br />e clareza.
          </h1>
          <ul className="flex flex-col gap-4">
            {highlights.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-[15px] text-[#EAE7DF]">
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-white/10">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="pt-1">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-[#EAE7DF]/80">Funciona offline e pode ser instalado na tela inicial.</p>
        <div className="pointer-events-none absolute -bottom-24 -right-24 size-72 rounded-full bg-[#A3B5A5]/20" />
      </aside>
      <main className="flex flex-1 items-center justify-center px-5 pb-10 pt-[max(2.5rem,env(safe-area-inset-top))]">
        <div className="w-full max-w-sm animate-fade-in">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <LogoMark />
            <span className="font-semibold tracking-tight">My Planner</span>
          </div>
          <Outlet />
        </div>
      </main>
    </div>
  )
}
