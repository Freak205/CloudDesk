import { Link } from 'react-router-dom'
import { Activity, ArrowRight, CheckCircle2, Flag, MessageSquare, PencilLine, PlusCircle, RefreshCw, UserCheck } from 'lucide-react'
import { relativeTime, formatDate } from '../../utils/format'
import { ACTIVITY_LABELS } from '../../utils/constants'
import EmptyState from '../ui/EmptyState'
import ErrorState from '../ui/ErrorState'
import { SectionLoader } from '../ui/Spinner'

const ICONS = {
  incident_created: { icon: PlusCircle, cls: 'bg-indigo-50 text-indigo-600' },
  incident_updated: { icon: PencilLine, cls: 'bg-slate-100 text-slate-600' },
  status_changed: { icon: RefreshCw, cls: 'bg-amber-50 text-amber-600' },
  priority_changed: { icon: Flag, cls: 'bg-orange-50 text-orange-600' },
  assignment_changed: { icon: UserCheck, cls: 'bg-blue-50 text-blue-600' },
  comment_added: { icon: MessageSquare, cls: 'bg-slate-100 text-slate-600' },
  incident_resolved: { icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-600' },
}

const show = (v) => (v === null || v === undefined || v === '' ? 'None' : typeof v === 'object' ? v.name || JSON.stringify(v) : String(v))

/** Shared list of activity entries. showIncident links the entry to its incident (dashboard feed). */
export function ActivityList({ activities, showIncident = false }) {
  return (
    <ol className="space-y-5">
      {activities.map((a, idx) => {
        const meta = ICONS[a.action] || { icon: Activity, cls: 'bg-slate-100 text-slate-600' }
        const Icon = meta.icon
        const inc = a.incident && typeof a.incident === 'object' ? a.incident : null
        return (
          <li key={a._id} className="relative flex gap-3">
            {idx < activities.length - 1 && <span className="absolute left-4 top-9 -ml-px h-[calc(100%-1rem)] w-px bg-slate-200" aria-hidden="true" />}
            <span className={`z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${meta.cls}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1 pb-1">
              <p className="text-sm text-slate-800">
                <span className="font-medium">{a.performedBy?.name || 'Someone'}</span>{' '}
                <span className="text-slate-600">{a.description || ACTIVITY_LABELS[a.action] || a.action}</span>
              </p>
              {showIncident && inc && (
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  <Link to={`/incidents/${inc._id}`} className="font-mono text-indigo-600 hover:underline">{inc.incidentId}</Link> {inc.title}
                </p>
              )}
              {(a.action === 'status_changed' || a.action === 'priority_changed' || a.action === 'assignment_changed') && (
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{show(a.previousValue)}</span>
                  <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-700">{show(a.newValue)}</span>
                </p>
              )}
              <p className="mt-0.5 text-xs text-slate-400" title={formatDate(a.createdAt)}>{relativeTime(a.createdAt)}</p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export default function ActivityTimeline({ activities, loading, error, onRetry, showIncident }) {
  if (loading && !activities) return <SectionLoader height="h-40" />
  if (error && !activities) return <ErrorState message={error} onRetry={onRetry} />
  if (!activities?.length) return <EmptyState icon={Activity} title="No activity yet" description="Changes to this incident will appear here." />
  return <ActivityList activities={activities} showIncident={showIncident} />
}
