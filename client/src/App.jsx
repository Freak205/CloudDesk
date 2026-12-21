import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import AppShell from './components/layout/AppShell'
import { AdminRoute, ProtectedRoute, PublicOnlyRoute } from './components/RouteGuards'
import { PageSpinner } from './components/ui/Spinner'

const Login = lazy(() => import('./pages/Login'))
const Register = lazy(() => import('./pages/Register'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const IncidentList = lazy(() => import('./pages/IncidentList'))
const CreateIncident = lazy(() => import('./pages/CreateIncident'))
const IncidentDetails = lazy(() => import('./pages/IncidentDetails'))
const EditIncident = lazy(() => import('./pages/EditIncident'))
const MyAssignments = lazy(() => import('./pages/MyAssignments'))
const UserManagement = lazy(() => import('./pages/UserManagement'))
const Settings = lazy(() => import('./pages/Settings'))
const NotFound = lazy(() => import('./pages/NotFound'))

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Suspense fallback={<PageSpinner />}>
          <Routes>
            <Route element={<PublicOnlyRoute />}>
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route element={<AppShell />}>
                <Route index element={<Dashboard />} />
                <Route path="incidents" element={<IncidentList />} />
                <Route path="incidents/new" element={<CreateIncident />} />
                <Route path="incidents/:id" element={<IncidentDetails />} />
                <Route path="incidents/:id/edit" element={<EditIncident />} />
                <Route path="assignments" element={<MyAssignments />} />
                <Route element={<AdminRoute />}>
                  <Route path="users" element={<UserManagement />} />
                </Route>
                <Route path="settings" element={<Settings />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </AuthProvider>
    </ToastProvider>
  )
}
