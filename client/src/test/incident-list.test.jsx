import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as incidentsApi from '../api/incidentsApi'
import IncidentList from '../pages/IncidentList'
import { renderWithProviders, currentPath } from './utils'
import { adminUser, engineerUser, incidentList, incidents, pagination, httpError } from './fixtures'

vi.mock('../api/authApi')
vi.mock('../api/incidentsApi')
vi.mock('../api/usersApi')

const lastParams = () => incidentsApi.listIncidents.mock.calls.at(-1)[0]
const render = (opts = {}) => renderWithProviders(<IncidentList />, { route: '/incidents', user: adminUser, ...opts })

describe('Incident list', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    incidentsApi.listIncidents.mockResolvedValue(incidentList())
  })

  it('renders rows with status and priority badges', async () => {
    render()
    const row = (await screen.findByText('VPN tunnel flapping')).closest('tr')
    expect(within(row).getByText('INC-0002')).toBeInTheDocument()
    expect(within(row).getByText('In Progress')).toBeInTheDocument()
    expect(within(row).getByText('Critical')).toBeInTheDocument()
    expect(within(row).getByText('Unassigned')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(incidents.length + 1)
    expect(lastParams()).toMatchObject({ page: 1, limit: 10, sort: 'createdAt', order: 'desc' })
  })

  it('calls the API with the status, priority and sort filters', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText('VPN tunnel flapping')
    await user.selectOptions(screen.getByLabelText('Filter by status'), 'Resolved')
    await waitFor(() => expect(lastParams()).toMatchObject({ status: 'Resolved', page: 1 }))
    await user.selectOptions(screen.getByLabelText('Filter by priority'), 'High')
    await waitFor(() => expect(lastParams()).toMatchObject({ status: 'Resolved', priority: 'High' }))
    await user.selectOptions(screen.getByLabelText('Sort incidents'), 'Priority (high to low)')
    await waitFor(() => expect(lastParams()).toMatchObject({ sort: 'priority', order: 'desc' }))
    expect(currentPath()).toContain('status=Resolved')
  })

  it('debounces the search input', async () => {
    const user = userEvent.setup()
    render()
    await screen.findByText('VPN tunnel flapping')
    const callsBefore = incidentsApi.listIncidents.mock.calls.length
    await user.type(screen.getByLabelText('Search incidents'), 'vpn')
    // Not fired per keystroke
    expect(incidentsApi.listIncidents.mock.calls.length).toBe(callsBefore)
    await waitFor(() => expect(lastParams()).toMatchObject({ search: 'vpn', page: 1 }), { timeout: 3000 })
    expect(incidentsApi.listIncidents.mock.calls.length).toBe(callsBefore + 1)
  })

  it('shows the unfiltered empty state', async () => {
    incidentsApi.listIncidents.mockResolvedValue({ incidents: [], pagination: pagination({ total: 0, pages: 0 }) })
    render()
    expect(await screen.findByText('No incidents yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Create incident' })).toBeInTheDocument()
  })

  it('shows a filtered empty state when filters match nothing', async () => {
    incidentsApi.listIncidents.mockResolvedValue({ incidents: [], pagination: pagination({ total: 0, pages: 0 }) })
    render({ route: '/incidents?status=Closed' })
    expect(await screen.findByText('No incidents match your filters')).toBeInTheDocument()
    expect(lastParams()).toMatchObject({ status: 'Closed' })
  })

  it('shows an error state and retries', async () => {
    const user = userEvent.setup()
    incidentsApi.listIncidents.mockRejectedValueOnce(httpError(500, 'Server exploded'))
    render()
    expect(await screen.findByText('Server exploded')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText('VPN tunnel flapping')).toBeInTheDocument()
    expect(incidentsApi.listIncidents).toHaveBeenCalledTimes(2)
  })

  it('renders pagination controls and requests the next page', async () => {
    const user = userEvent.setup()
    incidentsApi.listIncidents.mockResolvedValue(incidentList({ pagination: pagination({ total: 25, pages: 3 }) }))
    render()
    expect(await screen.findByText(/Page 1 of 3/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ page: 2 }))
  })

  it('shows delete actions for admins only', async () => {
    const { unmount } = render()
    expect(await screen.findByRole('button', { name: 'Delete INC-0001' })).toBeInTheDocument()
    unmount()
    render({ user: engineerUser })
    await screen.findByText('VPN tunnel flapping')
    expect(screen.queryByRole('button', { name: /^Delete INC/ })).not.toBeInTheDocument()
  })
})
