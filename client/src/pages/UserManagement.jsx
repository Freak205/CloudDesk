import { useState } from 'react'
import { Search, UserCheck, UserX, Users as UsersIcon } from 'lucide-react'
import { listUsers, setUserStatus, updateUser } from '../api/usersApi'
import { getErrorMessage } from '../api/errors'
import { useAuth } from '../hooks/useAuth'
import { useDebounce } from '../hooks/useDebounce'
import { useFetch } from '../hooks/useFetch'
import { useToast } from '../hooks/useToast'
import { formatDate } from '../utils/format'
import Avatar from '../components/ui/Avatar'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/ui/Pagination'
import { SectionLoader } from '../components/ui/Spinner'
import { Table, TBody, Td, Th, THead, Tr } from '../components/ui/Table'

const selectCls = 'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30'

export default function UserManagement() {
  const { user: me } = useAuth()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [active, setActive] = useState('')
  const [page, setPage] = useState(1)
  const debounced = useDebounce(search, 400)
  const [action, setAction] = useState(null) // { type: 'role'|'status', user, value }
  const [busy, setBusy] = useState(false)

  const params = { page, limit: 10 }
  if (debounced.trim()) params.search = debounced.trim()
  if (role) params.role = role
  if (active) params.isActive = active
  const { data, loading, error, reload } = useFetch(() => listUsers(params), JSON.stringify(params))
  const users = data?.users

  const filter = (setter) => (e) => {
    setter(e.target.value)
    setPage(1)
  }

  const confirm = async () => {
    setBusy(true)
    try {
      if (action.type === 'role') {
        await updateUser(action.user._id, { role: action.value })
        toast.success(`${action.user.name} is now ${action.value === 'admin' ? 'an admin' : 'an engineer'}.`)
      } else {
        await setUserStatus(action.user._id, action.value)
        toast.success(`${action.user.name} ${action.value ? 'activated' : 'deactivated'}.`)
      }
      setAction(null)
      reload()
    } catch (err) {
      toast.error(getErrorMessage(err))
      setAction(null)
    } finally {
      setBusy(false)
    }
  }

  const dialog = action && {
    title: action.type === 'role' ? 'Change role?' : action.value ? 'Activate user?' : 'Deactivate user?',
    message:
      action.type === 'role'
        ? `Change ${action.user.name} from ${action.user.role} to ${action.value}? Their permissions change immediately.`
        : action.value
          ? `${action.user.name} will be able to sign in again.`
          : `${action.user.name} will be signed out and unable to sign in until reactivated.`,
    label: action.type === 'role' ? 'Change role' : action.value ? 'Activate' : 'Deactivate',
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Users" description="Manage roles and access for everyone in your workspace." />
      <Card bodyClassName="p-0">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" value={search} onChange={filter(setSearch)} placeholder="Search by name or email" aria-label="Search users" className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30" />
          </div>
          <select aria-label="Filter by role" className={selectCls} value={role} onChange={filter(setRole)}>
            <option value="">All roles</option>
            <option value="admin">Admin</option>
            <option value="engineer">Engineer</option>
          </select>
          <select aria-label="Filter by status" className={selectCls} value={active} onChange={filter(setActive)}>
            <option value="">All statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
          <Button variant="ghost" size="sm" disabled={!search && !role && !active} onClick={() => { setSearch(''); setRole(''); setActive(''); setPage(1) }}>Clear</Button>
        </div>

        {loading && !users ? (
          <SectionLoader height="h-64" />
        ) : error && !users ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !users?.length ? (
          <EmptyState icon={UsersIcon} title="No users found" description="Try adjusting your search or filters." />
        ) : (
          <div className={loading ? 'opacity-60 transition-opacity' : ''}>
            <Table>
              <THead>
                <tr><Th>User</Th><Th>Role</Th><Th>Status</Th><Th>Joined</Th><Th><span className="sr-only">Actions</span></Th></tr>
              </THead>
              <TBody>
                {users.map((u) => {
                  const self = u._id === me._id
                  return (
                    <Tr key={u._id}>
                      <Td>
                        <span className="flex items-center gap-3">
                          <Avatar name={u.name} />
                          <span>
                            <span className="block font-medium text-slate-900">{u.name}{self && <span className="ml-1.5 text-xs font-normal text-slate-400">(you)</span>}</span>
                            <span className="block text-xs text-slate-500">{u.email}</span>
                          </span>
                        </span>
                      </Td>
                      <Td>
                        <select
                          aria-label={`Role for ${u.name}`}
                          className={selectCls}
                          value={u.role}
                          disabled={self}
                          title={self ? 'You cannot change your own role' : undefined}
                          onChange={(e) => setAction({ type: 'role', user: u, value: e.target.value })}
                        >
                          <option value="admin">Admin</option>
                          <option value="engineer">Engineer</option>
                        </select>
                      </Td>
                      <Td>
                        <Badge className={u.isActive ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' : 'bg-slate-100 text-slate-600 ring-slate-500/20'}>{u.isActive ? 'Active' : 'Inactive'}</Badge>
                      </Td>
                      <Td className="whitespace-nowrap text-xs text-slate-500">{formatDate(u.createdAt, false)}</Td>
                      <Td className="text-right">
                        {!self && (
                          <Button variant={u.isActive ? 'secondary' : 'primary'} size="sm" onClick={() => setAction({ type: 'status', user: u, value: !u.isActive })}>
                            {u.isActive ? <UserX className="h-3.5 w-3.5" aria-hidden="true" /> : <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        )}
                      </Td>
                    </Tr>
                  )
                })}
              </TBody>
            </Table>
            <Pagination pagination={data.pagination} onPageChange={setPage} />
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(action)}
        title={dialog?.title}
        message={dialog?.message}
        confirmLabel={dialog?.label}
        variant={action?.type === 'status' && !action.value ? 'danger' : 'primary'}
        loading={busy}
        onConfirm={confirm}
        onCancel={() => setAction(null)}
      />
    </div>
  )
}
