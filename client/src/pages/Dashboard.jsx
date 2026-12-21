import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, AlertTriangle, CheckCircle2, Clock, FolderOpen, Layers, UserX } from 'lucide-react'
import { getActivity, getCharts, getStats } from '../api/dashboardApi'
import { listIncidents } from '../api/incidentsApi'
import { useFetch } from '../hooks/useFetch'
import Card from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import ErrorState from '../components/ui/ErrorState'
import { SectionLoader } from '../components/ui/Spinner'
import StatCard from '../components/ui/StatCard'
import { ActivityList } from '../components/incidents/ActivityTimeline'
import IncidentTable from '../components/incidents/IncidentTable'
import { PriorityChart, StatusChart, TrendChart } from '../components/dashboard/Charts'

const RECENT_PARAMS = { limit: 5, sort: 'createdAt', order: 'desc' }
const TREND_WINDOWS = [7, 14, 30, 90]
const hasData = (arr) => Array.isArray(arr) && arr.some((d) => d.value > 0)

function Section({ state, isEmpty, empty, children, height }) {
  if (state.loading && !state.data) return <SectionLoader height={height} />
  if (state.error && !state.data) return <ErrorState message={state.error} onRetry={state.reload} />
  if (isEmpty) return empty
  return children
}

export default function Dashboard() {
  const stats = useFetch(getStats, 'stats')
  const [days, setDays] = useState(14)
  const charts = useFetch(() => getCharts(days), `charts-${days}`)
  const activity = useFetch(() => getActivity(10), 'activity')
  const recent = useFetch(() => listIncidents(RECENT_PARAMS), 'recent')
  const s = stats.data?.stats

  return (
    <div className="space-y-6">
      <section aria-label="Key metrics">
        {stats.error && !s ? (
          <Card><ErrorState message={stats.error} onRetry={stats.reload} /></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Total incidents" value={s?.total} icon={Layers} tone="slate" loading={stats.loading && !s} />
            <StatCard label="Open" value={s?.open} icon={FolderOpen} tone="indigo" loading={stats.loading && !s} />
            <StatCard label="In progress" value={s?.inProgress} icon={Clock} tone="amber" loading={stats.loading && !s} />
            <StatCard label="Resolved" value={s?.resolved} icon={CheckCircle2} tone="emerald" loading={stats.loading && !s} />
            <StatCard label="Critical (active)" value={s?.critical} icon={AlertTriangle} tone="red" loading={stats.loading && !s} />
          </div>
        )}
        {s && s.unassigned > 0 && (
          <p className="mt-3 flex items-center gap-2 text-xs text-slate-500">
            <UserX className="h-3.5 w-3.5" aria-hidden="true" /> {s.unassigned} unassigned incident{s.unassigned === 1 ? '' : 's'} waiting for an owner.{' '}
            <Link to="/incidents?assignedTo=unassigned" className="font-medium text-indigo-600 hover:underline">View</Link>
          </p>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Status distribution" description="All incidents by current status">
          <Section state={charts} height="h-64" isEmpty={!hasData(charts.data?.byStatus)} empty={<EmptyState title="No incidents yet" description="Charts will appear once incidents are created." />}>
            <StatusChart data={charts.data?.byStatus || []} />
          </Section>
        </Card>
        <Card title="Priority distribution" description="All incidents by priority">
          <Section state={charts} height="h-64" isEmpty={!hasData(charts.data?.byPriority)} empty={<EmptyState title="No incidents yet" description="Charts will appear once incidents are created." />}>
            <PriorityChart data={charts.data?.byPriority || []} />
          </Section>
        </Card>
      </div>

      <Card
        title="Created vs resolved"
        description={`Last ${days} days (UTC)`}
        actions={
          <div role="group" aria-label="Trend window" className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            {TREND_WINDOWS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${days === d ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
              >
                {d}d
              </button>
            ))}
          </div>
        }
      >
        {charts.error && charts.data && (
          <p role="alert" className="mb-3 text-xs text-red-600">
            Could not load the {days}-day trend: {charts.error}{' '}
            <button type="button" onClick={charts.reload} className="font-medium underline">Retry</button>
          </p>
        )}
        <div className={charts.loading && charts.data ? 'opacity-60 transition-opacity' : ''} aria-busy={charts.loading}>
        <Section
          state={charts}
          height="h-72"
          isEmpty={!charts.data?.creationTrend?.some((d) => d.count > 0) && !charts.data?.resolutionTrend?.some((d) => d.count > 0)}
          empty={<EmptyState title="No activity in this period" description="Trends show up once incidents are created or resolved." />}
        >
          <TrendChart creation={charts.data?.creationTrend || []} resolution={charts.data?.resolutionTrend || []} />
        </Section>
        </div>
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-3">
        <Card title="Recent incidents" className="xl:col-span-2" bodyClassName="p-0" actions={<Link to="/incidents" className="text-xs font-medium text-indigo-600 hover:underline">View all</Link>}>
          <Section state={recent} height="h-56" isEmpty={!recent.data?.incidents?.length} empty={<EmptyState title="No incidents yet" description="Newly created incidents will be listed here." action={<Link to="/incidents/new" className="text-sm font-medium text-indigo-600 hover:underline">Create an incident</Link>} />}>
            <IncidentTable incidents={recent.data?.incidents || []} compact />
          </Section>
        </Card>
        <Card title="Recent activity">
          <Section state={activity} height="h-56" isEmpty={!activity.data?.activities?.length} empty={<EmptyState icon={Activity} title="No activity yet" description="Updates across incidents will appear here." />}>
            <ActivityList activities={activity.data?.activities || []} showIncident />
          </Section>
        </Card>
      </div>
    </div>
  )
}
