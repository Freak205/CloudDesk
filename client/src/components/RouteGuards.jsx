import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { PageSpinner } from './ui/Spinner'
import { isAdmin } from '../utils/permissions'
import Forbidden from '../pages/Forbidden'

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <PageSpinner label="Loading session" />
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}

export function PublicOnlyRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <PageSpinner label="Loading session" />
  // Honour the page the visitor originally asked for (set by ProtectedRoute) once they sign in.
  if (user) return <Navigate to={location.state?.from || '/'} replace />
  return <Outlet />
}

export function AdminRoute() {
  const { user } = useAuth()
  if (!isAdmin(user)) return <Forbidden />
  return <Outlet />
}
