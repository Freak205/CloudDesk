import { PRIORITY_STYLES, STATUS_STYLES } from '../../utils/constants'
import { AlertTriangle } from 'lucide-react'

export default function Badge({ className = '', children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${className}`}>
      {children}
    </span>
  )
}

export function StatusBadge({ status }) {
  const s = STATUS_STYLES[status]
  return (
    <Badge className={s?.badge || 'bg-slate-100 text-slate-700 ring-slate-500/20'}>
      <span className={`h-1.5 w-1.5 rounded-full ${s?.dot || 'bg-slate-400'}`} aria-hidden="true" />
      {status}
    </Badge>
  )
}

export function PriorityBadge({ priority }) {
  const p = PRIORITY_STYLES[priority]
  return (
    <Badge className={p?.badge || 'bg-slate-100 text-slate-700 ring-slate-500/20'}>
      {priority === 'Critical' ? (
        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
      ) : (
        <span className={`h-1.5 w-1.5 rounded-full ${p?.dot || 'bg-slate-400'}`} aria-hidden="true" />
      )}
      {priority}
    </Badge>
  )
}
