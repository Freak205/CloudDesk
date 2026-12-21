import { Link } from 'react-router-dom'
import { ShieldOff } from 'lucide-react'
import EmptyState from '../components/ui/EmptyState'

export default function Forbidden({ message = 'You do not have permission to view this page.' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <EmptyState
        icon={ShieldOff}
        title="Access denied"
        description={message}
        action={<Link to="/" className="inline-flex h-9 items-center rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700">Back to overview</Link>}
      />
    </div>
  )
}
