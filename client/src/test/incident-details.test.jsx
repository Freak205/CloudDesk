import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route } from 'react-router-dom'
import * as incidentsApi from '../api/incidentsApi'
import * as commentsApi from '../api/commentsApi'
import * as usersApi from '../api/usersApi'
import IncidentDetails from '../pages/IncidentDetails'
import { renderWithProviders } from './utils'
import { adminUser, engineerUser, otherEngineer, incident, activities, comments, httpError } from './fixtures'

vi.mock('../api/authApi')
vi.mock('../api/incidentsApi')
vi.mock('../api/commentsApi')
vi.mock('../api/usersApi')

const routes = <Route path="/incidents/:id" element={<IncidentDetails />} />
const render = (user) => renderWithProviders(null, { route: '/incidents/inc_1', user, routes })

describe('Incident details', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    incidentsApi.getIncident.mockResolvedValue({ incident: incident() })
    incidentsApi.getActivity.mockResolvedValue({ activities })
    commentsApi.listComments.mockResolvedValue({ comments })
    usersApi.listAssignable.mockResolvedValue({ users: [adminUser, engineerUser] })
  })

  it('renders incident fields and the activity timeline', async () => {
    render(adminUser)
    expect(await screen.findByRole('heading', { name: 'Database connection pool exhausted' })).toBeInTheDocument()
    expect(screen.getByText('INC-0001')).toBeInTheDocument()
    expect(screen.getByText('Primary database refuses new connections during peak load.')).toBeInTheDocument()
    expect(screen.getAllByText('Database').length).toBeGreaterThan(0)
    expect(screen.getAllByText('High').length).toBeGreaterThan(0)
    // reporter + assignee emails
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('eli@example.com')).toBeInTheDocument()
    // activity
    expect(await screen.findByText('changed status from Open to In Progress')).toBeInTheDocument()
    expect(screen.getByText('added a comment')).toBeInTheDocument()
    expect(incidentsApi.getIncident).toHaveBeenCalledWith('inc_1')
  })

  it('admin sees edit, delete and assignee controls', async () => {
    render(adminUser)
    await screen.findByRole('heading', { name: 'Database connection pool exhausted' })
    expect(screen.getByRole('link', { name: /edit/i })).toHaveAttribute('href', '/incidents/inc_1/edit')
    expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument()
    expect(await screen.findByLabelText('Assignee')).toBeInTheDocument()
    expect(screen.getByLabelText('Status')).toBeEnabled()
  })

  it('assigned engineer sees manage controls but no delete/assignee', async () => {
    render(engineerUser)
    await screen.findByRole('heading', { name: 'Database connection pool exhausted' })
    expect(screen.getByLabelText('Status')).toBeInTheDocument()
    expect(screen.getByLabelText('Priority')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /edit/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Assignee')).not.toBeInTheDocument()
  })

  it('non-assigned engineer gets a read-only message', async () => {
    render(otherEngineer)
    await screen.findByRole('heading', { name: 'Database connection pool exhausted' })
    expect(screen.getByText(/only an admin or the assigned engineer can change it/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Status')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /edit/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument()
  })

  it('changing priority calls updateIncident and reloads', async () => {
    const u = userEvent.setup()
    incidentsApi.updateIncident.mockResolvedValue({ incident: incident({ priority: 'Low' }) })
    render(adminUser)
    await u.selectOptions(await screen.findByLabelText('Priority'), 'Low')
    await waitFor(() => expect(incidentsApi.updateIncident).toHaveBeenCalledWith('inc_1', { priority: 'Low' }))
    await waitFor(() => expect(incidentsApi.getIncident).toHaveBeenCalledTimes(2))
  })

  it('resolving requires resolution details', async () => {
    const u = userEvent.setup()
    incidentsApi.updateIncident.mockResolvedValue({ incident: incident({ status: 'Resolved' }) })
    render(adminUser)
    await u.selectOptions(await screen.findByLabelText('Status'), 'Resolved')
    await u.click(await screen.findByRole('button', { name: 'Set Resolved' }))
    expect(await screen.findByText('Resolution details are required.')).toBeInTheDocument()
    expect(incidentsApi.updateIncident).not.toHaveBeenCalled()
    await u.type(screen.getByLabelText(/Resolution details/), 'Restarted the pool')
    await u.click(screen.getByRole('button', { name: 'Set Resolved' }))
    await waitFor(() =>
      expect(incidentsApi.updateIncident).toHaveBeenCalledWith('inc_1', { status: 'Resolved', resolutionDetails: 'Restarted the pool' }),
    )
  })

  it('shows a not-found page on 404 and an error state with retry otherwise', async () => {
    incidentsApi.getIncident.mockRejectedValueOnce(httpError(404, 'Incident not found'))
    const { unmount } = render(adminUser)
    expect(await screen.findByText(/not found|404/i)).toBeInTheDocument()
    unmount()
    const u = userEvent.setup()
    incidentsApi.getIncident.mockRejectedValueOnce(httpError(500, 'Boom'))
    render(adminUser)
    expect(await screen.findByText('Boom')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByRole('heading', { name: 'Database connection pool exhausted' })).toBeInTheDocument()
  })
})

describe('Comments on the details page', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    incidentsApi.getIncident.mockResolvedValue({ incident: incident() })
    incidentsApi.getActivity.mockResolvedValue({ activities: [] })
    usersApi.listAssignable.mockResolvedValue({ users: [] })
  })

  it('lists existing comments', async () => {
    commentsApi.listComments.mockResolvedValue({ comments })
    render(engineerUser)
    expect(await screen.findByText('Investigating the pool settings.')).toBeInTheDocument()
    expect(screen.getByText('Raised max connections to 200.')).toBeInTheDocument()
  })

  it('shows an empty state with no comments', async () => {
    commentsApi.listComments.mockResolvedValue({ comments: [] })
    render(engineerUser)
    expect(await screen.findByText('No comments yet')).toBeInTheDocument()
  })

  it('blocks empty comments', async () => {
    const u = userEvent.setup()
    commentsApi.listComments.mockResolvedValue({ comments: [] })
    render(engineerUser)
    await u.click(await screen.findByRole('button', { name: /post comment/i }))
    expect(await screen.findByText('Write a comment before posting.')).toBeInTheDocument()
    await u.type(screen.getByLabelText('Add a comment'), '   ')
    await u.click(screen.getByRole('button', { name: /post comment/i }))
    expect(commentsApi.addComment).not.toHaveBeenCalled()
  })

  it('posts a comment, clears the field and refreshes the list', async () => {
    const u = userEvent.setup()
    const added = { _id: 'c_3', incident: 'inc_1', author: { _id: engineerUser._id, name: engineerUser.name, email: engineerUser.email, role: 'engineer' }, content: 'Rolled out the fix.', createdAt: '2026-02-02T10:00:00.000Z', updatedAt: '2026-02-02T10:00:00.000Z' }
    commentsApi.listComments.mockResolvedValueOnce({ comments: [] }).mockResolvedValue({ comments: [added] })
    commentsApi.addComment.mockResolvedValue({ comment: added })
    render(engineerUser)
    const box = await screen.findByLabelText('Add a comment')
    await u.type(box, '  Rolled out the fix.  ')
    await u.click(screen.getByRole('button', { name: /post comment/i }))
    await waitFor(() => expect(commentsApi.addComment).toHaveBeenCalledWith('inc_1', 'Rolled out the fix.'))
    const list = await screen.findByRole('list')
    expect(await within(list).findByText('Rolled out the fix.')).toBeInTheDocument()
    expect(box).toHaveValue('')
    expect(await screen.findByText('Comment added.')).toBeInTheDocument()
    // activity refreshed too
    await waitFor(() => expect(incidentsApi.getActivity).toHaveBeenCalledTimes(2))
  })

  it('shows an error toast when posting fails and keeps the text', async () => {
    const u = userEvent.setup()
    commentsApi.listComments.mockResolvedValue({ comments: [] })
    commentsApi.addComment.mockRejectedValue(httpError(500, 'Could not save comment'))
    render(engineerUser)
    const box = await screen.findByLabelText('Add a comment')
    await u.type(box, 'Hello team')
    await u.click(screen.getByRole('button', { name: /post comment/i }))
    expect(await screen.findByText('Could not save comment')).toBeInTheDocument()
    expect(box).toHaveValue('Hello team')
  })
})
