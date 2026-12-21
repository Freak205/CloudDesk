import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Input, Select, Textarea } from '../ui/Field'
import Button from '../ui/Button'
import { CATEGORIES, LIMITS, PRIORITIES, STATUSES } from '../../utils/constants'
import { listAssignable } from '../../api/usersApi'
import { useFetch } from '../../hooks/useFetch'

const needsResolution = (s) => s === 'Resolved' || s === 'Closed'

function validate(v, isEdit) {
  const e = {}
  const title = v.title.trim()
  const desc = v.description.trim()
  if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax)
    e.title = `Title must be ${LIMITS.titleMin}-${LIMITS.titleMax} characters.`
  if (desc.length < LIMITS.descMin || desc.length > LIMITS.descMax)
    e.description = `Description must be ${LIMITS.descMin}-${LIMITS.descMax} characters.`
  if (!v.category) e.category = 'Select a category.'
  if (!v.priority) e.priority = 'Select a priority.'
  if (isEdit && needsResolution(v.status) && !v.resolutionDetails.trim())
    e.resolutionDetails = 'Resolution details are required when resolving or closing an incident.'
  return e
}

export default function IncidentForm({ incident, admin, submitting, serverErrors = {}, submitLabel, cancelTo, onSubmit }) {
  const isEdit = Boolean(incident)
  const [values, setValues] = useState({
    title: incident?.title ?? '',
    description: incident?.description ?? '',
    category: incident?.category ?? 'Infrastructure',
    priority: incident?.priority ?? 'Medium',
    status: incident?.status ?? 'Open',
    // Details from an earlier resolution are not carried into the form once the incident is reopened.
    resolutionDetails: needsResolution(incident?.status) ? (incident?.resolutionDetails ?? '') : '',
    assignedTo: incident?.assignedTo?._id ?? '',
  })
  const [clientErrors, setClientErrors] = useState({})
  const { data: assignable } = useFetch(() => (admin ? listAssignable() : Promise.resolve(null)), `assignable-${admin}`)

  const set = (field) => (e) => {
    setValues((v) => ({ ...v, [field]: e.target.value }))
    setClientErrors((c) => ({ ...c, [field]: undefined }))
  }
  const errors = { ...serverErrors, ...Object.fromEntries(Object.entries(clientErrors).filter(([, m]) => m)) }

  const handleSubmit = (e) => {
    e.preventDefault()
    const errs = validate(values, isEdit)
    setClientErrors(errs)
    if (Object.keys(errs).length) return
    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      category: values.category,
      priority: values.priority,
    }
    if (isEdit) {
      payload.status = values.status
      const shown = needsResolution(incident.status) ? incident.resolutionDetails || '' : ''
      if (needsResolution(values.status) || values.resolutionDetails.trim() !== shown) {
        payload.resolutionDetails = values.resolutionDetails.trim()
      }
      if (admin && values.assignedTo !== (incident.assignedTo?._id ?? '')) payload.assignedTo = values.assignedTo || null
    } else if (admin && values.assignedTo) {
      payload.assignedTo = values.assignedTo
    }
    onSubmit(payload)
  }

  const assigneeOptions = (assignable?.users || []).map((u) => ({ value: u._id, label: `${u.name} (${u.role})` }))
  if (incident?.assignedTo && !assigneeOptions.some((o) => o.value === incident.assignedTo._id)) {
    assigneeOptions.push({ value: incident.assignedTo._id, label: incident.assignedTo.name })
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <Input label="Title" required value={values.title} onChange={set('title')} error={errors.title} maxLength={LIMITS.titleMax + 20} placeholder="Short summary of the incident" />
      <Textarea
        label="Description"
        required
        rows={6}
        value={values.description}
        onChange={set('description')}
        error={errors.description}
        hint={`${values.description.trim().length}/${LIMITS.descMax} characters`}
        placeholder="What happened, what is affected, and what has been tried so far?"
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <Select label="Category" required options={CATEGORIES} value={values.category} onChange={set('category')} error={errors.category} />
        <Select label="Priority" required options={PRIORITIES} value={values.priority} onChange={set('priority')} error={errors.priority} />
      </div>
      {admin && (
        <Select label="Assignee" value={values.assignedTo} onChange={set('assignedTo')} error={errors.assignedTo} placeholder="Unassigned" options={assigneeOptions} />
      )}
      {isEdit && (
        <>
          <Select label="Status" required options={STATUSES} value={values.status} onChange={set('status')} error={errors.status} />
          <Textarea
            label="Resolution details"
            required={needsResolution(values.status)}
            rows={4}
            value={values.resolutionDetails}
            onChange={set('resolutionDetails')}
            error={errors.resolutionDetails}
            placeholder="Describe how the incident was resolved"
          />
        </>
      )}
      <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-5">
        <Link to={cancelTo} className="inline-flex h-9 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
          Cancel
        </Link>
        <Button type="submit" loading={submitting}>
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
