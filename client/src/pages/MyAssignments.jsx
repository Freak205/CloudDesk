import IncidentBrowser from '../components/incidents/IncidentBrowser'
import PageHeader from '../components/ui/PageHeader'

const FIXED = { assignedTo: 'me' }

export default function MyAssignments() {
  return (
    <div className="space-y-5">
      <PageHeader title="My Assignments" description="Incidents currently assigned to you." />
      <IncidentBrowser fixedParams={FIXED} statusTabs showAssignee={false} emptyTitle="Nothing assigned to you" emptyDescription="Incidents assigned to you will show up here." />
    </div>
  )
}
