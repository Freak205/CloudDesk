import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getIncident, updateIncident } from '../api/incidentsApi'
import { getErrorMessage, getFieldErrors } from '../api/errors'
import { useAuth } from '../hooks/useAuth'
import { useFetch } from '../hooks/useFetch'
import { useToast } from '../hooks/useToast'
import { canEditIncident, isAdmin } from '../utils/permissions'
import Card from '../components/ui/Card'
import ErrorState from '../components/ui/ErrorState'
import { SectionLoader } from '../components/ui/Spinner'
import IncidentForm from '../components/incidents/IncidentForm'
import Forbidden from './Forbidden'
import NotFound from './NotFound'

export default function EditIncident() {
  const { id } = useParams()
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { data, loading, error, status, reload } = useFetch(() => getIncident(id), id)
  const [submitting, setSubmitting] = useState(false)
  const [serverErrors, setServerErrors] = useState({})
  const [denied, setDenied] = useState('')

  if (loading && !data) return <SectionLoader height="h-64" />
  if (status === 404) return <NotFound />
  if (status === 403) return <Forbidden message="You do not have access to this incident." />
  if (error && !data) return <ErrorState message={error} onRetry={reload} />
  const incident = data.incident
  if (!canEditIncident(user, incident) || denied) {
    return <Forbidden message={denied || 'Only admins or the assigned engineer can edit this incident.'} />
  }

  const onSubmit = async (payload) => {
    setSubmitting(true)
    setServerErrors({})
    try {
      await updateIncident(incident._id, payload)
      toast.success('Incident updated.')
      navigate(`/incidents/${incident._id}`)
    } catch (err) {
      if (err?.response?.status === 403) setDenied(getErrorMessage(err))
      setServerErrors(getFieldErrors(err))
      toast.error(getErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Card title={`Edit ${incident.incidentId}`} description="Update the incident details, status and resolution.">
        <IncidentForm incident={incident} admin={isAdmin(user)} submitting={submitting} serverErrors={serverErrors} submitLabel="Save changes" cancelTo={`/incidents/${incident._id}`} onSubmit={onSubmit} />
      </Card>
    </div>
  )
}
