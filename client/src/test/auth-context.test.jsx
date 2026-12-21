import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as authApi from '../api/authApi'
import { AuthProvider } from '../context/AuthContext'
import { useAuth } from '../hooks/useAuth'
import { adminUser, engineerUser, httpError } from './fixtures'

vi.mock('../api/authApi')

function Probe() {
  const { user, loading, login, logout } = useAuth()
  return (
    <div>
      <p data-testid="state">{loading ? 'loading' : user ? `user:${user.name}` : 'anonymous'}</p>
      <button onClick={() => login({ email: 'a@b.co', password: 'x' }).catch(() => {})}>do-login</button>
      <button onClick={() => logout().catch(() => {})}>do-logout</button>
    </div>
  )
}

const renderProbe = () => render(<AuthProvider><Probe /></AuthProvider>)

describe('AuthContext', () => {
  beforeEach(() => vi.clearAllMocks())

  it('boots by calling /auth/me and stores the user', async () => {
    authApi.me.mockResolvedValue({ user: adminUser })
    renderProbe()
    expect(screen.getByTestId('state')).toHaveTextContent('loading')
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('user:Ada Admin'))
    expect(authApi.me).toHaveBeenCalledTimes(1)
  })

  it('treats a 401 on boot as logged out', async () => {
    authApi.me.mockRejectedValue(httpError(401, 'Not authenticated'))
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('anonymous'))
  })

  it('login updates the user; logout calls the API and clears it', async () => {
    const u = userEvent.setup()
    authApi.me.mockRejectedValue(httpError(401))
    authApi.login.mockResolvedValue({ user: engineerUser })
    authApi.logout.mockResolvedValue({ message: 'ok' })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('anonymous'))

    await u.click(screen.getByText('do-login'))
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('user:Eli Engineer'))
    expect(authApi.login).toHaveBeenCalledWith({ email: 'a@b.co', password: 'x' })

    await u.click(screen.getByText('do-logout'))
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('anonymous'))
    expect(authApi.logout).toHaveBeenCalledTimes(1)
  })

  it('clears the user locally even when the logout request fails', async () => {
    const u = userEvent.setup()
    authApi.me.mockResolvedValue({ user: adminUser })
    authApi.logout.mockRejectedValue(new Error('Network Error'))
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('user:Ada Admin'))
    await u.click(screen.getByText('do-logout'))
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('anonymous'))
  })

  it('never stores tokens or user data in web storage', async () => {
    const u = userEvent.setup()
    authApi.me.mockRejectedValue(httpError(401))
    authApi.login.mockResolvedValue({ user: engineerUser })
    renderProbe()
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('anonymous'))
    await u.click(screen.getByText('do-login'))
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('user:Eli Engineer'))
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })
})
