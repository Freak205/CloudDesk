import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as usersApi from '../api/usersApi'
import UserManagement from '../pages/UserManagement'
import { renderWithProviders } from './utils'
import { adminUser, engineerUser, otherEngineer, pagination, httpError } from './fixtures'

vi.mock('../api/authApi')
vi.mock('../api/usersApi')

const lastParams = () => usersApi.listUsers.mock.calls.at(-1)[0]
const render = () => renderWithProviders(<UserManagement />, { user: adminUser })

describe('User management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    usersApi.listUsers.mockResolvedValue({ users: [adminUser, engineerUser, otherEngineer], pagination: pagination() })
    usersApi.updateUser.mockResolvedValue({ user: { ...engineerUser, role: 'admin' } })
    usersApi.setUserStatus.mockResolvedValue({ user: { ...engineerUser, isActive: false } })
  })

  it('renders users with roles and status', async () => {
    render()
    expect(await screen.findByText('Eli Engineer')).toBeInTheDocument()
    expect(screen.getByText('olga@example.com')).toBeInTheDocument()
    expect(screen.getByLabelText('Role for Eli Engineer')).toHaveValue('engineer')
    expect(screen.getByLabelText('Role for Ada Admin')).toHaveValue('admin')
    expect(within(screen.getByText('Olga Operator').closest('tr')).getByText('Inactive')).toBeInTheDocument()
    expect(lastParams()).toEqual({ page: 1, limit: 10 })
  })

  it('protects the current account (role select disabled, no deactivate)', async () => {
    render()
    await screen.findByText('Eli Engineer')
    expect(screen.getByLabelText('Role for Ada Admin')).toBeDisabled()
    expect(screen.getByLabelText('Role for Eli Engineer')).toBeEnabled()
    const adminRow = screen.getByText('Ada Admin').closest('tr')
    expect(within(adminRow).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Deactivate' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Activate' })).toHaveLength(1)
  })

  it('changes a role only after confirmation', async () => {
    const u = userEvent.setup()
    render()
    await u.selectOptions(await screen.findByLabelText('Role for Eli Engineer'), 'admin')
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Change role?')).toBeInTheDocument()
    expect(usersApi.updateUser).not.toHaveBeenCalled()
    await u.click(within(dialog).getByRole('button', { name: 'Change role' }))
    await waitFor(() => expect(usersApi.updateUser).toHaveBeenCalledWith('u_eng1', { role: 'admin' }))
    expect(await screen.findByText('Eli Engineer is now an admin.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(usersApi.listUsers).toHaveBeenCalledTimes(2)
  })

  it('cancelling the role dialog does not call the API', async () => {
    const u = userEvent.setup()
    render()
    await u.selectOptions(await screen.findByLabelText('Role for Eli Engineer'), 'admin')
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(usersApi.updateUser).not.toHaveBeenCalled()
  })

  it('deactivates a user through the confirm dialog', async () => {
    const u = userEvent.setup()
    render()
    await u.click(await screen.findByRole('button', { name: 'Deactivate' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Deactivate user?')).toBeInTheDocument()
    await u.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(usersApi.setUserStatus).not.toHaveBeenCalled()

    await u.click(screen.getByRole('button', { name: 'Deactivate' }))
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(usersApi.setUserStatus).toHaveBeenCalledWith('u_eng1', false))
    expect(await screen.findByText('Eli Engineer deactivated.')).toBeInTheDocument()
  })

  it('activates an inactive user', async () => {
    const u = userEvent.setup()
    usersApi.setUserStatus.mockResolvedValue({ user: { ...otherEngineer, isActive: true } })
    render()
    await u.click(await screen.findByRole('button', { name: 'Activate' }))
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Activate' }))
    await waitFor(() => expect(usersApi.setUserStatus).toHaveBeenCalledWith('u_eng2', true))
  })

  it('shows feedback when the server rejects with 409 (last admin)', async () => {
    const u = userEvent.setup()
    usersApi.updateUser.mockRejectedValue(httpError(409, 'Cannot demote the last active admin'))
    render()
    await u.selectOptions(await screen.findByLabelText('Role for Eli Engineer'), 'admin')
    await u.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Change role' }))
    expect(await screen.findByText('Cannot demote the last active admin')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })

  it('sends search (debounced), role and status filters and resets to page 1', async () => {
    const u = userEvent.setup()
    render()
    await screen.findByText('Eli Engineer')
    await u.type(screen.getByLabelText('Search users'), ' eli ')
    await waitFor(() => expect(lastParams()).toMatchObject({ search: 'eli', page: 1 }), { timeout: 3000 })
    await u.selectOptions(screen.getByLabelText('Filter by role'), 'engineer')
    await waitFor(() => expect(lastParams()).toMatchObject({ search: 'eli', role: 'engineer' }))
    await u.selectOptions(screen.getByLabelText('Filter by status'), 'Inactive')
    await waitFor(() => expect(lastParams()).toMatchObject({ isActive: 'false' }))
  })

  it('paginates and shows empty / error states', async () => {
    const u = userEvent.setup()
    usersApi.listUsers.mockResolvedValue({ users: [adminUser, engineerUser], pagination: pagination({ total: 25, pages: 3 }) })
    const { unmount } = render()
    expect(await screen.findByText(/Page 1 of 3/)).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: 'Next page' }))
    await waitFor(() => expect(lastParams()).toMatchObject({ page: 2 }))
    unmount()

    usersApi.listUsers.mockResolvedValue({ users: [], pagination: pagination({ total: 0, pages: 0 }) })
    const second = render()
    expect(await screen.findByText('No users found')).toBeInTheDocument()
    second.unmount()

    usersApi.listUsers.mockRejectedValueOnce(httpError(500, 'Users failed')).mockResolvedValue({ users: [adminUser], pagination: pagination() })
    render()
    expect(await screen.findByText('Users failed')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText('Ada Admin')).toBeInTheDocument()
  })
})
