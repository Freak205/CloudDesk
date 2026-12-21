import { useState } from 'react'
import { updateIncident } from '../../api/incidentsApi'
import { getErrorMessage } from '../../api/errors'
import { listAssignable } from '../../api/usersApi'
import { useFetch } from '../../hooks/useFetch'
import { useToast } from '../../hooks/useToast'
import { PRIORITIES, STATUSES } from '../../utils/constants'
import { canEditIncident, isAdmin } from '../../utils/permissions'
import Button from '../ui/Button'
import { Select, Textarea } from '../ui/Field'

const needsResolution = (s) => s === 'Resolved' || s === 'Closed'

/** Quick status / priority / assignee controls. Read-only note when the user lacks permission. */
export default function IncidentActions({ incident, user, onChanged }) {
  const toast = useToast()
  const editable = canEditIncident(user, incident)
  const admin = isAdmin(user)
  const [busy, setBusy] = useState(false)
  const [pendingStatus, setPendingStatus] = useState(null)
  const [resolution, setResolution] = useState('')
  const [resError, setResError] = useState('')
  const { data: assignable } = useFetch(() => (admin ? listAssignable() : Promise.resolve(null)), `assignable-${admin}`)

  if (!editable) {
    return <p className="text-sm text-slate-500">You can view this incident, but only an admin or the assigned engineer can change it.</p>
  }

  const apply = async (patch, message) => {
    setBusy(true)
    try {
      await updateIncident(incident._id, patch)
      toast.success(message)
      setPendingStatus(null)
      setResolution('')
      onChanged()
    } catch (err) {
      toast.error(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const onStatus = (e) => {
    const s = e.target.value
    if (s === incident.status) return
    if (needsResolution(s)) {
      setPendingStatus(s)
      // Only Resolved -> Closed may reuse existing details; a reopened incident needs fresh ones.
      setResolution(needsResolution(incident.status) ? incident.resolutionDetails || '' : '')
      setResError('')
    } else {
      setPendingStatus(null)
      apply({ status: s }, `Status changed to ${s}.`)
    }
  }

  const confirmResolution = () => {
    if (!resolution.trim()) return setResError('Resolution details are required.')
    apply({ status: pendingStatus, resolutionDetails: resolution.trim() }, `Status changed to ${pendingStatus}.`)
  }

  const assigneeOptions = (assignable?.users || []).map((u) => ({ value: u._id, label: `${u.name} (${u.role})` }))

  return (
    <div className="space-y-4">
      <Select label="Status" value={pendingStatus || incident.status} disabled={busy} onChange={onStatus} options={STATUSES} />
      {pendingStatus && (
        <div className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
          <Textarea label={`Resolution details (required for ${pendingStatus})`} rows={3} value={resolution} onChange={(e) => { setResolution(e.target.value); setResError('') }} error={resError} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setPendingStatus(null)}>Cancel</Button>
            <Button size="sm" loading={busy} onClick={confirmResolution}>Set {pendingStatus}</Button>
          </div>
        </div>
      )}
      <Select label="Priority" value={incident.priority} disabled={busy} onChange={(e) => apply({ priority: e.target.value }, `Priority changed to ${e.target.value}.`)} options={PRIORITIES} />
      {admin && (
        <Select
          label="Assignee"
          value={incident.assignedTo?._id || ''}
          disabled={busy}
          placeholder="Unassigned"
          onChange={(e) => apply({ assignedTo: e.target.value || null }, e.target.value ? 'Incident assigned.' : 'Incident unassigned.')}
          options={assigneeOptions}
        />
      )}
    </div>
  )
}
