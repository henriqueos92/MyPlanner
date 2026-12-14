import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'

const signIn = vi.fn()
vi.mock('@/services/auth/authService', () => ({ authService: { signIn: (...a: unknown[]) => signIn(...a) } }))

const { LoginPage } = await import('@/modules/auth/pages/LoginPage')

function renderLogin() {
  const router = createMemoryRouter(
    [
      { path: '/entrar', element: <LoginPage /> },
      { path: '/', element: <p>início</p> },
    ],
    { initialEntries: ['/entrar'] },
  )
  render(<RouterProvider router={router} />)
}

describe('LoginPage', () => {
  it('valida os campos antes de enviar', async () => {
    renderLogin()
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('Informe um e-mail válido')).toBeInTheDocument()
    expect(screen.getByText('Informe sua senha')).toBeInTheDocument()
    expect(signIn).not.toHaveBeenCalled()
  })

  it('mostra o erro de credenciais retornado pelo serviço', async () => {
    signIn.mockRejectedValueOnce(new Error('E-mail ou senha incorretos.'))
    renderLogin()
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@x.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'errada123')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.')
  })

  it('entra e redireciona ao início', async () => {
    signIn.mockResolvedValueOnce(undefined)
    renderLogin()
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@x.com')
    await userEvent.type(screen.getByLabelText('Senha'), 'certa1234')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('início')).toBeInTheDocument()
    expect(signIn).toHaveBeenCalledWith('ana@x.com', 'certa1234')
  })
})
