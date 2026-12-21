export const ROLES = { ADMIN: 'admin', ENGINEER: 'engineer' }
export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical']
export const STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed']
export const CATEGORIES = ['Infrastructure', 'Networking', 'Database', 'Application', 'Security', 'Other']

export const LIMITS = {
  titleMin: 3,
  titleMax: 150,
  descMin: 10,
  descMax: 5000,
  commentMax: 2000,
  passwordMin: 8,
}

// Single source of truth for status/priority colors (badges + charts)
export const STATUS_STYLES = {
  Open: { hex: '#6366f1', badge: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20', dot: 'bg-indigo-500' },
  'In Progress': { hex: '#f59e0b', badge: 'bg-amber-50 text-amber-800 ring-amber-600/20', dot: 'bg-amber-500' },
  Resolved: { hex: '#10b981', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20', dot: 'bg-emerald-500' },
  Closed: { hex: '#94a3b8', badge: 'bg-slate-100 text-slate-700 ring-slate-500/20', dot: 'bg-slate-400' },
}

export const PRIORITY_STYLES = {
  Low: { hex: '#64748b', badge: 'bg-slate-100 text-slate-700 ring-slate-500/20', dot: 'bg-slate-400' },
  Medium: { hex: '#3b82f6', badge: 'bg-blue-50 text-blue-700 ring-blue-600/20', dot: 'bg-blue-500' },
  High: { hex: '#f97316', badge: 'bg-orange-50 text-orange-700 ring-orange-600/20', dot: 'bg-orange-500' },
  Critical: { hex: '#ef4444', badge: 'bg-red-50 text-red-700 ring-red-600/20', dot: 'bg-red-500' },
}

export const SORT_OPTIONS = [
  { value: 'createdAt:desc', label: 'Newest first' },
  { value: 'createdAt:asc', label: 'Oldest first' },
  { value: 'priority:desc', label: 'Priority (high to low)' },
  { value: 'priority:asc', label: 'Priority (low to high)' },
  { value: 'updatedAt:desc', label: 'Recently updated' },
]

export const ACTIVITY_LABELS = {
  incident_created: 'Incident created',
  incident_updated: 'Incident updated',
  status_changed: 'Status changed',
  priority_changed: 'Priority changed',
  assignment_changed: 'Assignment changed',
  comment_added: 'Comment added',
  incident_resolved: 'Incident resolved',
}
