import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2 } from 'lucide-react'
import { deleteIncident, getActivity, getIncident } from '../api/incidentsApi'
import { getErrorMessage } from '../api/errors'
import { useAuth } from '../hooks/useAuth'
import { useFetch } from '../hooks/useFetch'
import { useToast } from '../hooks/useToast'
import { canEditIncident, isAdmin } from '../utils/permissions'
import { formatDate } from '../utils/format'
import Avatar from '../components/ui/Avatar'
import { PriorityBadge, StatusBadge } from '../components/ui/Badge'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import ErrorState from '../components/ui/ErrorState'
import { SectionLoader } from '../components/ui/Spinner'
import ActivityTimeline from '../components/incidents/ActivityTimeline'
import CommentSection from '../components/incidents/CommentSection'
import IncidentActions from '../components/incidents/IncidentActions'
import Forbidden from './Forbidden'
import NotFound from './NotFound'

function Person({ person, empty }) {
  if (!person) return <span className="text-slate-400">{empty}</span>
  return (
    <span className="flex items-center gap-2">
      <Avatar name={person.name} size="sm" />
      <span>
        <span className="block text-sm text-slate-900">{person.name}</span>
        <span className="block text-xs text-slate-500">{person.email}</span>
      </span>
    </span>
  )
}

function Meta({ label, children }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-slate-800">{children}</dd>
    </div>
  )
}

export default function IncidentDetails() {
  const { id } = useParams()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const inc = useFetch(() => getIncident(id), id)
  const act = useFetch(() => getActivity(id, { limit: 50 }), id)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  if (inc.loading && !inc.data) return <SectionLoader height="h-64" />
  if (inc.status === 404) return <NotFound />
  if (inc.status === 403) return <Forbidden message="You do not have access to this incident." />
  if (inc.error && !inc.data) return <div className="rounded-xl border border-slate-200 bg-white"><ErrorState message={inc.error} onRetry={inc.reload} /></div>

  const incident = inc.data.incident
  const refreshAll = () => {
    inc.reload()
    act.reload()
  }

  const doDelete = async () => {
    setDeleting(true)
    try {
      await deleteIncident(incident._id)
      toast.success(`${incident.incidentId} deleted.`)
      navigate('/incidents', { replace: true })
    } catch (err) {
      toast.error(getErrorMessage(err))
      setConfirmDelete(false)
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-xs text-slate-500">{incident.incidentId}</p>
          <h2 className="mt-0.5 break-words text-xl font-semibold text-slate-900">{incident.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={incident.status} />
            <PriorityBadge priority={incident.priority} />
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">{incident.category}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canEditIncident(user, incident) && (
            <Link to={`/incidents/${incident._id}/edit`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
              <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
            </Link>
          )}
          {isAdmin(user) && (
            <Button variant="danger" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Description">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">{incident.description}</p>
          </Card>
          {incident.resolutionDetails && (
            <Card title="Resolution details">
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">{incident.resolutionDetails}</p>
              {incident.resolvedAt && <p className="mt-3 text-xs text-slate-500">Resolved {formatDate(incident.resolvedAt)}</p>}
            </Card>
          )}
          <Card title="Comments">
            <CommentSection incidentId={incident._id} onAdded={act.reload} />
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Details">
            <dl className="space-y-4">
              <Meta label="Reporter"><Person person={incident.reportedBy} empty="Unknown" /></Meta>
              <Meta label="Assignee"><Person person={incident.assignedTo} empty="Unassigned" /></Meta>
              <Meta label="Created">{formatDate(incident.createdAt)}</Meta>
              <Meta label="Last updated">{formatDate(incident.updatedAt)}</Meta>
              {incident.resolvedAt && <Meta label="Resolved">{formatDate(incident.resolvedAt)}</Meta>}
            </dl>
          </Card>
          <Card title="Manage">
            <IncidentActions incident={incident} user={user} onChanged={refreshAll} />
          </Card>
          <Card title="Activity">
            <ActivityTimeline activities={act.data?.activities} loading={act.loading} error={act.error} onRetry={act.reload} />
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete incident?"
        message={`${incident.incidentId} and all of its comments and activity will be permanently deleted. This cannot be undone.`}
        confirmLabel="Delete incident"
        loading={deleting}
        onConfirm={doDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  )
}
