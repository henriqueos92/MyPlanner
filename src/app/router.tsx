import type { ComponentType } from 'react'
import { createBrowserRouter } from 'react-router'
import { RedirectIfAuthenticated, RequireAuth } from '@/modules/auth/guards'
import { LoginPage } from '@/modules/auth/pages/LoginPage'
import { AppLayout } from './layouts/AppLayout'
import { AuthLayout } from './layouts/AuthLayout'
import { RouteError } from './RouteError'

/** Rotas carregadas sob demanda (code splitting por página). */
const page = <T,>(load: () => Promise<T>, pick: (m: T) => ComponentType) => ({
  lazy: async () => ({ Component: pick(await load()) }),
})

export const router = createBrowserRouter([
  {
    element: (
      <RedirectIfAuthenticated>
        <AuthLayout />
      </RedirectIfAuthenticated>
    ),
    children: [
      { path: '/entrar', element: <LoginPage /> },
      { path: '/cadastro', ...page(() => import('@/modules/auth/pages/SignupPage'), (m) => m.SignupPage) },
      {
        path: '/recuperar-senha',
        ...page(() => import('@/modules/auth/pages/ForgotPasswordPage'), (m) => m.ForgotPasswordPage),
      },
    ],
  },
  {
    element: <AuthLayout />,
    children: [
      {
        path: '/redefinir-senha',
        ...page(() => import('@/modules/auth/pages/ResetPasswordPage'), (m) => m.ResetPasswordPage),
      },
    ],
  },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
      { path: '/', ...page(() => import('@/modules/dashboard/DashboardPage'), (m) => m.DashboardPage) },
      { path: '/agenda', ...page(() => import('@/modules/calendar/CalendarPage'), (m) => m.CalendarPage) },
      { path: '/tarefas', ...page(() => import('@/modules/tasks/TasksPage'), (m) => m.TasksPage) },
      { path: '/lembretes', ...page(() => import('@/modules/reminders/RemindersPage'), (m) => m.RemindersPage) },
      { path: '/cadernos', ...page(() => import('@/modules/notebooks/NotebooksPage'), (m) => m.NotebooksPage) },
      { path: '/cadernos/:id', ...page(() => import('@/modules/notebooks/NotebookPage'), (m) => m.NotebookPage) },
      { path: '/projetos', ...page(() => import('@/modules/planning/PlanningPage'), (m) => m.PlanningPage) },
      { path: '/relatorios', ...page(() => import('@/modules/reports/ReportsPage'), (m) => m.ReportsPage) },
      { path: '/workspaces', ...page(() => import('@/modules/workspaces/WorkspacesPage'), (m) => m.WorkspacesPage) },
      {
        path: '/workspaces/:id',
        ...page(() => import('@/modules/workspaces/WorkspaceDetailPage'), (m) => m.WorkspaceDetailPage),
      },
      { path: '/convite/:token', ...page(() => import('@/modules/workspaces/InvitationPage'), (m) => m.InvitationPage) },
      { path: '/configuracoes', ...page(() => import('@/modules/settings/SettingsPage'), (m) => m.SettingsPage) },
      {
        path: '/configuracoes/contas',
        ...page(() => import('@/modules/settings/ConnectedAccountsPage'), (m) => m.ConnectedAccountsPage),
      },
      { path: '*', ...page(() => import('@/modules/shared/NotFoundPage'), (m) => m.NotFoundPage) },
        ],
      },
    ],
  },
])
