import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route } from 'react-router-dom'
import * as authApi from '../api/authApi'
import * as dashboardApi from '../api/dashboardApi'
import * as incidentsApi from '../api/incidentsApi'
import axiosClient from '../api/axiosClient'
import { getErrorMessage } from '../api/errors'
import Dashboard from '../pages/Dashboard'
import Login from '../pages/Login'
import { ProtectedRoute, PublicOnlyRoute } from '../components/RouteGuards'
import { renderWithProviders, currentPath } from './utils'
import { adminUser, engineerUser, stats, charts, activities, incidentList, httpError } from './fixtures'

vi.mock('../api/authApi')
vi.mock('../api/dashboardApi')
vi.mock('../api/incidentsApi')
vi.mock('../components/dashboard/Charts', () => ({
  StatusChart: () => <div />,
  PriorityChart: () => <div />,
  TrendChart: () => <div />,
}))

describe('Dashboard trend window selector', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dashboardApi.getStats.mockResolvedValue({ stats })
    dashboardApi.getCharts.mockResolvedValue(charts)
    dashboardApi.getActivity.mockResolvedValue({ activities })
    incidentsApi.listIncidents.mockResolvedValue(incidentList())
  })

  it('defaults to 14 days and refetches for 7, 30 and 90', async () => {
    const u = userEvent.setup()
    renderWithProviders(<Dashboard />, { user: adminUser })
    const group = await screen.findByRole('group', { name: 'Trend window' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '14d' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('Last 14 days (UTC)')).toBeInTheDocument()
    expect(dashboardApi.getCharts).toHaveBeenLastCalledWith(14)

    for (const d of [7, 30, 90]) {
      await u.click(screen.getByRole('button', { name: `${d}d` }))
      await waitFor(() => expect(dashboardApi.getCharts).toHaveBeenLastCalledWith(d))
      expect(screen.getByRole('button', { name: `${d}d` })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: '14d' })).toHaveAttribute('aria-pressed', 'false')
      expect(await screen.findByText(`Last ${d} days (UTC)`)).toBeInTheDocument()
    }
  })
})

describe('post-login redirect', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the user to the originally requested protected path', async () => {
    const u = userEvent.setup()
    authApi.login.mockResolvedValue({ user: engineerUser })
    const routes = (
      <>
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<Login />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="/incidents/:id" element={<p>Incident page</p>} />
          <Route path="/" element={<p>Home page</p>} />
        </Route>
      </>
    )
    renderWithProviders(null, { route: '/incidents/inc_5?tab=x', user: null, routes })
    await screen.findByLabelText('Email')
    expect(currentPath()).toBe('/login')
    await u.type(screen.getByLabelText('Email'), 'eli@example.com')
    await u.type(screen.getByLabelText('Password'), 'secret123')
    await u.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Incident page')).toBeInTheDocument()
    expect(currentPath()).toBe('/incidents/inc_5?tab=x')
  })

  it('redirects an already-authenticated visitor away from /login', async () => {
    const routes = (
      <>
        <Route element={<PublicOnlyRoute />}><Route path="/login" element={<Login />} /></Route>
        <Route path="/" element={<p>Home page</p>} />
      </>
    )
    renderWithProviders(null, { route: '/login', user: adminUser, routes })
    expect(await screen.findByText('Home page')).toBeInTheDocument()
  })
})

describe('deactivated account (403) interceptor', () => {
  const originalAdapter = axiosClient.defaults.adapter
  const failWith = (status, message) => {
    axiosClient.defaults.adapter = (config) =>
      Promise.reject(Object.assign(new Error('fail'), { config, response: { status, data: { message }, config, headers: {} } }))
  }
  afterEach(() => {
    axiosClient.defaults.adapter = originalAdapter
  })
  beforeEach(() => vi.clearAllMocks())

  const routes = (
    <>
      <Route path="/login" element={<p>Login screen</p>} />
      <Route element={<ProtectedRoute />}><Route path="/" element={<p>Private content</p>} /></Route>
    </>
  )

  it('ends the session and sends the user to /login', async () => {
    renderWithProviders(null, { route: '/', user: engineerUser, routes })
    await screen.findByText('Private content')
    failWith(403, 'Your account has been deactivated')
    await expect(axiosClient.get('/incidents')).rejects.toBeTruthy()
    expect(await screen.findByText('Login screen')).toBeInTheDocument()
  })

  it('does not end the session for other 403s', async () => {
    renderWithProviders(null, { route: '/', user: engineerUser, routes })
    await screen.findByText('Private content')
    failWith(403, 'Admin access required')
    await expect(axiosClient.get('/users')).rejects.toBeTruthy()
    expect(screen.getByText('Private content')).toBeInTheDocument()
  })

  it('Login shows the deactivated message returned by the server', async () => {
    const u = userEvent.setup()
    authApi.login.mockRejectedValue(httpError(403, 'Your account has been deactivated'))
    renderWithProviders(<Login />, { route: '/login' })
    await u.type(await screen.findByLabelText('Email'), 'eli@example.com')
    await u.type(screen.getByLabelText('Password'), 'secret123')
    await u.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Your account has been deactivated')).toBeInTheDocument()
  })
})

describe('getErrorMessage', () => {
  it('maps HTTP 429 without a server message to a friendly message', () => {
    expect(getErrorMessage({ response: { status: 429, data: {} } })).toBe('Too many requests. Please wait a moment and try again.')
  })
  it('prefers the server message and keeps other fallbacks', () => {
    expect(getErrorMessage({ response: { status: 429, data: { message: 'Slow down' } } })).toBe('Slow down')
    expect(getErrorMessage({ response: { status: 500, data: {} } })).toBe('Something went wrong. Please try again.')
    expect(getErrorMessage(new Error('Network Error'))).toMatch(/cannot reach the server/i)
  })
})
