import { useEffect, useState } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../hooks/useToast'
import Sidebar from './Sidebar'
import Header from './Header'

export default function AppShell() {
  const [open, setOpen] = useState(false)
  const { logout } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const handleLogout = async () => {
    try {
      await logout()
      toast.success('You have been logged out.')
    } catch {
      toast.info('Logged out locally. The server could not be reached.')
    }
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar open={open} onClose={() => setOpen(false)} onLogout={handleLogout} />
      <div className="lg:pl-64">
        <Header onMenu={() => setOpen(true)} onLogout={handleLogout} />
        <main className="mx-auto w-full max-w-7xl p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
