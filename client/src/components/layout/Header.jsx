import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronDown, ChevronRight, LogOut, Menu, Settings } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import Avatar from '../ui/Avatar'

function getCrumbs(pathname) {
  const p = pathname.replace(/\/+$/, '') || '/'
  if (p === '/') return [{ label: 'Overview' }]
  if (p === '/incidents') return [{ label: 'Incidents' }]
  if (p === '/incidents/new') return [{ label: 'Incidents', to: '/incidents' }, { label: 'Create Incident' }]
  if (/^\/incidents\/[^/]+\/edit$/.test(p)) {
    const id = p.split('/')[2]
    return [{ label: 'Incidents', to: '/incidents' }, { label: 'Details', to: `/incidents/${id}` }, { label: 'Edit' }]
  }
  if (p.startsWith('/incidents/')) return [{ label: 'Incidents', to: '/incidents' }, { label: 'Details' }]
  if (p === '/assignments') return [{ label: 'My Assignments' }]
  if (p === '/users') return [{ label: 'Users' }]
  if (p === '/settings') return [{ label: 'Settings' }]
  return [{ label: 'Not found' }]
}

export default function Header({ onMenu, onLogout }) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const crumbs = getCrumbs(pathname)
  const title = crumbs[crumbs.length - 1].label
  const [menuOpen, setMenuOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!menuOpen) return undefined
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setMenuOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
      <button type="button" onClick={onMenu} aria-label="Open navigation" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 lg:hidden">
        <Menu className="h-5 w-5" />
      </button>
      <div className="min-w-0 flex-1">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-xs text-slate-500 sm:flex">
          <Link to="/" className="hover:text-slate-700">CloudDesk</Link>
          {crumbs.map((c) => (
            <span key={c.label} className="flex items-center gap-1">
              <ChevronRight className="h-3 w-3" aria-hidden="true" />
              {c.to ? <Link to={c.to} className="hover:text-slate-700">{c.label}</Link> : <span aria-current="page">{c.label}</span>}
            </span>
          ))}
        </nav>
        <h1 className="truncate text-lg font-semibold text-slate-900">{title}</h1>
      </div>

      <div className="relative" ref={ref}>
        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label="Open user menu"
          className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <Avatar name={user?.name} />
          <span className="hidden text-left sm:block">
            <span className="block text-sm font-medium leading-tight text-slate-800">{user?.name}</span>
            <span className="block text-xs capitalize leading-tight text-slate-500">{user?.role}</span>
          </span>
          <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
        </button>
        {menuOpen && (
          <div role="menu" className="absolute right-0 mt-2 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
            <Link role="menuitem" to="/settings" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <Settings className="h-4 w-4" aria-hidden="true" /> Settings
            </Link>
            <button role="menuitem" type="button" onClick={onLogout} className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              <LogOut className="h-4 w-4" aria-hidden="true" /> Log out
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
