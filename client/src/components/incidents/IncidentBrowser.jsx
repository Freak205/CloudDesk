import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ClipboardList, SearchX } from 'lucide-react'
import { deleteIncident, listIncidents } from '../../api/incidentsApi'
import { getErrorMessage } from '../../api/errors'
import { useFetch } from '../../hooks/useFetch'
import { useToast } from '../../hooks/useToast'
import { STATUSES } from '../../utils/constants'
import Button from '../ui/Button'
import Card from '../ui/Card'
import ConfirmDialog from '../ui/ConfirmDialog'
import EmptyState from '../ui/EmptyState'
import ErrorState from '../ui/ErrorState'
import Pagination from '../ui/Pagination'
import { SectionLoader } from '../ui/Spinner'
import IncidentFilters from './IncidentFilters'
import IncidentTable from './IncidentTable'

const FILTER_KEYS = ['search', 'status', 'priority', 'category', 'assignedTo', 'sort']
const LIMIT = 10

/**
 * Server-driven incident list synced to the URL query string.
 * fixedParams: always-applied API params (e.g. { assignedTo: 'me' }).
 */
export default function IncidentBrowser({ fixedParams = {}, canDelete = false, statusTabs = false, showAssignee = true, emptyTitle, emptyDescription, emptyAction }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const toast = useToast()
  const [toDelete, setToDelete] = useState(null)
  const [deleting, setDeleting] = useState(false)

  const values = Object.fromEntries(FILTER_KEYS.map((k) => [k, searchParams.get(k) || '']))
  const page = Math.max(parseInt(searchParams.get('page') || '1', 10) || 1, 1)

  const update = (patch) => {
    const next = new URLSearchParams(searchParams)
    Object.entries(patch).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) next.delete(k)
      else next.set(k, String(v))
    })
    if (!('page' in patch)) next.delete('page')
    setSearchParams(next, { replace: true })
  }

  const [sort, order] = (values.sort || 'createdAt:desc').split(':')
  const params = { page, limit: LIMIT, sort, order }
  for (const k of ['search', 'status', 'priority', 'category', 'assignedTo']) if (values[k]) params[k] = values[k]
  Object.assign(params, fixedParams)

  const { data, loading, error, reload } = useFetch(() => listIncidents(params), `${searchParams.toString()}|${JSON.stringify(fixedParams)}`)

  const incidents = data?.incidents
  const pagination = data?.pagination
  const filtered = FILTER_KEYS.some((k) => values[k] && k !== 'sort')

  const confirmDelete = async () => {
    setDeleting(true)
    try {
      await deleteIncident(toDelete._id)
      toast.success(`${toDelete.incidentId} deleted.`)
      setToDelete(null)
      if (incidents.length === 1 && page > 1) update({ page: page - 1 })
      else reload()
    } catch (err) {
      toast.error(getErrorMessage(err))
      setToDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Card bodyClassName="p-0">
      {statusTabs && (
        <div role="tablist" aria-label="Filter by status" className="flex gap-1 overflow-x-auto border-b border-slate-100 px-3 pt-2">
          {['', ...STATUSES].map((s) => {
            const active = values.status === s
            return (
              <button
                key={s || 'all'}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => update({ status: s })}
                className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${active ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
              >
                {s || 'All'}
              </button>
            )
          })}
        </div>
      )}
      <IncidentFilters
        values={values}
        showStatus={!statusTabs}
        showAssignee={showAssignee}
        onChange={(patch) => update(patch)}
        onClear={() => setSearchParams(statusTabs && values.status ? { status: values.status } : {}, { replace: true })}
      />
      {loading && !incidents ? (
        <SectionLoader height="h-64" />
      ) : error && !incidents ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !incidents?.length ? (
        filtered ? (
          <EmptyState icon={SearchX} title="No incidents match your filters" description="Try adjusting or clearing the filters." />
        ) : (
          <EmptyState icon={ClipboardList} title={emptyTitle || 'No incidents yet'} description={emptyDescription} action={emptyAction} />
        )
      ) : (
        <div className={loading ? 'opacity-60 transition-opacity' : ''} aria-busy={loading}>
          {error && <div className="px-4 py-2 text-xs text-red-600" role="alert">{error} <Button variant="ghost" size="sm" onClick={reload}>Retry</Button></div>}
          <IncidentTable incidents={incidents} onDelete={canDelete ? setToDelete : undefined} />
          <Pagination pagination={pagination} onPageChange={(p) => update({ page: p })} />
        </div>
      )}
      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete incident?"
        message={toDelete ? `${toDelete.incidentId} "${toDelete.title}" and all of its comments and activity will be permanently deleted.` : ''}
        confirmLabel="Delete incident"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </Card>
  )
}
