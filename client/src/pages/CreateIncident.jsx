import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createIncident } from '../api/incidentsApi'
import { getErrorMessage, getFieldErrors } from '../api/errors'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { isAdmin } from '../utils/permissions'
import Card from '../components/ui/Card'
import IncidentForm from '../components/incidents/IncidentForm'

export default function CreateIncident() {
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [submitting, setSubmitting] = useState(false)
  const [serverErrors, setServerErrors] = useState({})

  const onSubmit = async (payload) => {
    setSubmitting(true)
    setServerErrors({})
    try {
      const { incident } = await createIncident(payload)
      toast.success(`${incident.incidentId} created.`)
      navigate(`/incidents/${incident._id}`)
    } catch (err) {
      const fields = getFieldErrors(err)
      setServerErrors(fields)
      toast.error(getErrorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Card title="Report a new incident" description="Provide as much detail as possible so the right engineer can pick it up quickly.">
        <IncidentForm admin={isAdmin(user)} submitting={submitting} serverErrors={serverErrors} submitLabel="Create incident" cancelTo="/incidents" onSubmit={onSubmit} />
      </Card>
    </div>
  )
}
