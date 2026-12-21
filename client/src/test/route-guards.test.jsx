import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import { Route } from 'react-router-dom'
import { AdminRoute, ProtectedRoute } from '../components/RouteGuards'
import Sidebar from '../components/layout/Sidebar'
import { renderWithProviders, currentPath } from './utils'
import { adminUser, engineerUser } from './fixtures'

vi.mock('../api/authApi')

const routes = (
  <>
    <Route path="/login" element={<p>Login screen</p>} />
    <Route element={<ProtectedRoute />}>
      <Route path="/" element={<p>Private content</p>} />
      <Route element={<AdminRoute />}>
        <Route path="/users" element={<p>Admin content</p>} />
      </Route>
    </Route>
  </>
)

describe('ProtectedRoute', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows a spinner while auth is loading', () => {
    renderWithProviders(null, { route: '/', user: adminUser, routes })
    expect(screen.getByRole('status')).toHaveTextContent(/loading session/i)
    expect(screen.queryByText('Private content')).not.toBeInTheDocument()
  })

  it('redirects unauthenticated users to /login', async () => {
    renderWithProviders(null, { route: '/', user: null, routes })
    expect(await screen.findByText('Login screen')).toBeInTheDocument()
    expect(currentPath()).toBe('/login')
  })

  it('renders the child for authenticated users', async () => {
    renderWithProviders(null, { route: '/', user: engineerUser, routes })
    expect(await screen.findByText('Private content')).toBeInTheDocument()
  })
})

describe('AdminRoute', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the forbidden state to engineers', async () => {
    renderWithProviders(null, { route: '/users', user: engineerUser, routes })
    expect(await screen.findByText('Access denied')).toBeInTheDocument()
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument()
  })

  it('renders for admins', async () => {
    renderWithProviders(null, { route: '/users', user: adminUser, routes })
    expect(await screen.findByText('Admin content')).toBeInTheDocument()
  })
})

describe('Sidebar navigation', () => {
  beforeEach(() => vi.clearAllMocks())
  const ui = <Sidebar open onClose={() => {}} onLogout={() => {}} />

  it('hides Users for engineers', async () => {
    renderWithProviders(ui, { user: engineerUser })
    await screen.findByText(engineerUser.name)
    expect(screen.getByRole('link', { name: 'Incidents' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument()
  })

  it('shows Users for admins', async () => {
    renderWithProviders(ui, { user: adminUser })
    expect(await screen.findByRole('link', { name: 'Users' })).toBeInTheDocument()
  })
})
