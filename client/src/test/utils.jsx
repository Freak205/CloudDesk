import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from '../context/AuthContext'
import { ToastProvider } from '../context/ToastContext'
import * as authApi from '../api/authApi'

export function LocationDisplay() {
  const l = useLocation()
  return <div data-testid="location">{l.pathname + l.search}</div>
}

/**
 * Renders `ui` (or a route table) inside MemoryRouter + ToastProvider + real AuthProvider.
 * Requires `vi.mock('../api/authApi')` in the calling test file; `user` is what /auth/me resolves
 * with (null => 401).
 * Options: route, user, routes (array of <Route/> elements; default: single catch-all showing `ui`).
 */
export function renderWithProviders(ui, { route = '/', user = null, routes } = {}) {
  authApi.me.mockReset()
  if (user) authApi.me.mockResolvedValue({ user })
  else authApi.me.mockRejectedValue({ response: { status: 401, data: { message: 'Not authenticated' } } })

  const result = render(
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider>
        <AuthProvider>
          <Routes>{routes || <Route path="*" element={ui} />}</Routes>
          <LocationDisplay />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  )
  return result
}

export const currentPath = () => document.querySelector('[data-testid="location"]')?.textContent
