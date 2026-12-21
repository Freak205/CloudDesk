import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { CATEGORIES, PRIORITIES, SORT_OPTIONS, STATUSES } from '../../utils/constants'
import { useDebounce } from '../../hooks/useDebounce'
import Button from '../ui/Button'

const selectCls =
  'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-700 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30'

export default function IncidentFilters({ values, onChange, onClear, showStatus = true, showAssignee = true }) {
  const [searchInput, setSearchInput] = useState(values.search || '')
  const debounced = useDebounce(searchInput, 400)
  const valuesSearch = useRef(values.search)
  useEffect(() => {
    valuesSearch.current = values.search
  })

  useEffect(() => {
    if (debounced !== (valuesSearch.current || '')) onChange({ search: debounced })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced])

  const hasFilters = Boolean(values.search || values.status || values.priority || values.category || values.assignedTo || (values.sort && values.sort !== 'createdAt:desc'))

  const clear = () => {
    setSearchInput('')
    onClear()
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
      <div className="relative min-w-[200px] flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search title, description or INC-0001"
          aria-label="Search incidents"
          className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
        />
      </div>
      {showStatus && (
        <select aria-label="Filter by status" className={selectCls} value={values.status || ''} onChange={(e) => onChange({ status: e.target.value })}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      )}
      <select aria-label="Filter by priority" className={selectCls} value={values.priority || ''} onChange={(e) => onChange({ priority: e.target.value })}>
        <option value="">All priorities</option>
        {PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      <select aria-label="Filter by category" className={selectCls} value={values.category || ''} onChange={(e) => onChange({ category: e.target.value })}>
        <option value="">All categories</option>
        {CATEGORIES.map((s) => <option key={s} value={s}>{s}</option>)}
      </select>
      {showAssignee && (
        <select aria-label="Filter by assignee" className={selectCls} value={values.assignedTo || ''} onChange={(e) => onChange({ assignedTo: e.target.value })}>
          <option value="">Any assignee</option>
          <option value="me">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
        </select>
      )}
      <select aria-label="Sort incidents" className={selectCls} value={values.sort || 'createdAt:desc'} onChange={(e) => onChange({ sort: e.target.value })}>
        {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Button variant="ghost" size="sm" onClick={clear} disabled={!hasFilters}>
        <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear
      </Button>
    </div>
  )
}
