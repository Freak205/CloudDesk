import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route } from 'react-router-dom'
import * as incidentsApi from '../api/incidentsApi'
import * as usersApi from '../api/usersApi'
import CreateIncident from '../pages/CreateIncident'
import { renderWithProviders, currentPath } from './utils'
import { adminUser, engineerUser, incident, httpError } from './fixtures'

vi.mock('../api/authApi')
vi.mock('../api/incidentsApi')
vi.mock('../api/usersApi')

const routes = (
  <>
    <Route path="/incidents/new" element={<CreateIncident />} />
    <Route path="/incidents/:id" element={<p>Details page</p>} />
  </>
)
const render = (user) => renderWithProviders(null, { route: '/incidents/new', user, routes })

const fill = async (u, title = 'Router down', description = 'The edge router is not responding.') => {
  await u.type(await screen.findByLabelText(/Title/), title)
  await u.type(screen.getByLabelText(/Description/), description)
}

describe('Create incident form', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    usersApi.listAssignable.mockResolvedValue({ users: [adminUser, engineerUser] })
    incidentsApi.createIncident.mockResolvedValue({ incident: incident({ _id: 'inc_9', incidentId: 'INC-0009' }) })
  })

  it('validates empty title and description', async () => {
    const u = userEvent.setup()
    render(engineerUser)
    await u.click(await screen.findByRole('button', { name: 'Create incident' }))
    expect(await screen.findByText('Title must be 3-150 characters.')).toBeInTheDocument()
    expect(screen.getByText('Description must be 10-5000 characters.')).toBeInTheDocument()
    expect(incidentsApi.createIncident).not.toHaveBeenCalled()
  })

  it('rejects too-short title/description and an overlong title', async () => {
    const u = userEvent.setup()
    render(engineerUser)
    await fill(u, 'ab', 'too short')
    await u.click(screen.getByRole('button', { name: 'Create incident' }))
    expect(await screen.findByText('Title must be 3-150 characters.')).toBeInTheDocument()
    expect(screen.getByText('Description must be 10-5000 characters.')).toBeInTheDocument()

    const title = screen.getByLabelText(/Title/)
    await u.clear(title)
    await u.click(title)
    await u.paste('x'.repeat(151))
    await u.click(screen.getByRole('button', { name: 'Create incident' }))
    expect(await screen.findByText('Title must be 3-150 characters.')).toBeInTheDocument()
    expect(incidentsApi.createIncident).not.toHaveBeenCalled()
  })

  it('engineer: no assignee select, payload has no assignedTo, navigates to details', async () => {
    const u = userEvent.setup()
    render(engineerUser)
    await fill(u)
    expect(screen.queryByLabelText('Assignee')).not.toBeInTheDocument()
    await u.selectOptions(screen.getByLabelText(/Category/), 'Networking')
    await u.selectOptions(screen.getByLabelText(/Priority/), 'High')
    await u.click(screen.getByRole('button', { name: 'Create incident' }))
    expect(await screen.findByText('Details page')).toBeInTheDocument()
    expect(incidentsApi.createIncident).toHaveBeenCalledWith({
      title: 'Router down',
      description: 'The edge router is not responding.',
      category: 'Networking',
      priority: 'High',
    })
    expect(currentPath()).toBe('/incidents/inc_9')
  })

  it('admin: sees the assignee select and sends assignedTo', async () => {
    const u = userEvent.setup()
    render(adminUser)
    await fill(u)
    const select = await screen.findByLabelText('Assignee')
    await screen.findByRole('option', { name: 'Eli Engineer (engineer)' })
    await u.selectOptions(select, 'Eli Engineer (engineer)')
    await u.click(screen.getByRole('button', { name: 'Create incident' }))
    await waitFor(() => expect(incidentsApi.createIncident).toHaveBeenCalledTimes(1))
    expect(incidentsApi.createIncident.mock.calls[0][0]).toMatchObject({ title: 'Router down', assignedTo: 'u_eng1' })
  })

  it('admin: omits assignedTo when left unassigned', async () => {
    const u = userEvent.setup()
    render(adminUser)
    await fill(u)
    await u.click(await screen.findByRole('button', { name: 'Create incident' }))
    await waitFor(() => expect(incidentsApi.createIncident).toHaveBeenCalledTimes(1))
    expect(incidentsApi.createIncident.mock.calls[0][0]).not.toHaveProperty('assignedTo')
  })

  it('shows a server error toast and server field errors, staying on the page', async () => {
    const u = userEvent.setup()
    incidentsApi.createIncident.mockRejectedValue(
      httpError(400, 'Validation failed', { details: [{ path: 'title', message: 'Title is invalid on server' }] }),
    )
    render(engineerUser)
    await fill(u)
    await u.click(screen.getByRole('button', { name: 'Create incident' }))
    expect(await screen.findByText('Title is invalid on server')).toBeInTheDocument()
    expect(screen.getByText('Validation failed')).toBeInTheDocument()
    expect(currentPath()).toBe('/incidents/new')
  })
})
