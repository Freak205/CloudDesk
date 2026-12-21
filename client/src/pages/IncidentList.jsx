import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { isAdmin } from '../utils/permissions'
import IncidentBrowser from '../components/incidents/IncidentBrowser'
import PageHeader from '../components/ui/PageHeader'

export default function IncidentList() {
  const { user } = useAuth()
  return (
    <div className="space-y-5">
      <PageHeader title="Incidents" description="Search, filter and triage every incident across the platform." actions={<Link to="/incidents/new" className="inline-flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"><Plus className="h-4 w-4" aria-hidden="true" /> New incident</Link>} />
      <IncidentBrowser
        canDelete={isAdmin(user)}
        emptyTitle="No incidents yet"
        emptyDescription="Create the first incident to get started."
        emptyAction={<Link to="/incidents/new" className="inline-flex h-9 items-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">Create incident</Link>}
      />
    </div>
  )
}
