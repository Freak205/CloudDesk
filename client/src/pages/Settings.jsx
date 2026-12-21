import { useState } from 'react'
import { KeyRound, ShieldCheck, UserRound } from 'lucide-react'
import { updateProfile } from '../api/usersApi'
import { getErrorMessage, getFieldErrors } from '../api/errors'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../hooks/useToast'
import { LIMITS } from '../utils/constants'
import { formatDate } from '../utils/format'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import { Input } from '../components/ui/Field'
import PageHeader from '../components/ui/PageHeader'

function ProfileCard() {
  const { user, setUser } = useAuth()
  const toast = useToast()
  const [name, setName] = useState(user.name)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const n = name.trim()
    if (n.length < 2) return setError('Name must be at least 2 characters.')
    setError('')
    setSaving(true)
    try {
      const { user: u } = await updateProfile({ name: n })
      setUser(u)
      toast.success('Profile updated.')
    } catch (err) {
      setError(getFieldErrors(err).name || getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="Profile" description="Your name is visible to your teammates.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input label="Full name" value={name} onChange={(e) => { setName(e.target.value); setError('') }} error={error} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Email" value={user.email} readOnly disabled />
          <Input label="Role" value={user.role} readOnly disabled className="capitalize" />
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={saving} disabled={name.trim() === user.name}>Save profile</Button>
        </div>
      </form>
    </Card>
  )
}

function PasswordCard() {
  const { user } = useAuth()
  const toast = useToast()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => {
    setForm({ ...form, [k]: e.target.value })
    setErrors({ ...errors, [k]: undefined })
  }

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!form.current) errs.current = 'Enter your current password.'
    if (form.next.length < LIMITS.passwordMin) errs.next = `Password must be at least ${LIMITS.passwordMin} characters.`
    if (form.confirm !== form.next) errs.confirm = 'Passwords do not match.'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setSaving(true)
    try {
      await updateProfile({ name: user.name, currentPassword: form.current, newPassword: form.next })
      setForm({ current: '', next: '', confirm: '' })
      toast.success('Password changed.')
    } catch (err) {
      const f = getFieldErrors(err)
      setErrors({ current: f.currentPassword, next: f.newPassword, general: !f.currentPassword && !f.newPassword ? getErrorMessage(err) : undefined })
      toast.error(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card title="Change password" description="Use a strong password you do not use elsewhere.">
      <form onSubmit={submit} noValidate className="space-y-4">
        {errors.general && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errors.general}</div>}
        <Input label="Current password" type="password" autoComplete="current-password" value={form.current} onChange={set('current')} error={errors.current} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="New password" type="password" autoComplete="new-password" value={form.next} onChange={set('next')} error={errors.next} />
          <Input label="Confirm new password" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={saving}><KeyRound className="h-4 w-4" aria-hidden="true" /> Update password</Button>
        </div>
      </form>
    </Card>
  )
}

export default function Settings() {
  const { user } = useAuth()
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Settings" description="Manage your profile and account security." />
      <ProfileCard />
      <PasswordCard />
      <Card title="Session">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div className="flex items-start gap-3">
            <UserRound className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            <div><dt className="text-xs text-slate-500">Signed in as</dt><dd className="text-slate-800">{user.email}</dd></div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 text-slate-400" aria-hidden="true" />
            <div><dt className="text-xs text-slate-500">Authentication</dt><dd className="text-slate-800">Secure session cookie (httpOnly)</dd></div>
          </div>
          <div><dt className="text-xs text-slate-500">Account created</dt><dd className="text-slate-800">{formatDate(user.createdAt)}</dd></div>
          <div><dt className="text-xs text-slate-500">Last profile update</dt><dd className="text-slate-800">{formatDate(user.updatedAt)}</dd></div>
        </dl>
      </Card>
    </div>
  )
}
