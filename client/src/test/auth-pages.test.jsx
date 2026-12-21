import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route } from 'react-router-dom'
import * as authApi from '../api/authApi'
import Login from '../pages/Login'
import Register from '../pages/Register'
import { renderWithProviders, currentPath } from './utils'
import { engineerUser, httpError } from './fixtures'

vi.mock('../api/authApi')

const authRoutes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route path="/register" element={<Register />} />
    <Route path="/" element={<p>Home page</p>} />
  </>
)

describe('Login page', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows validation messages for empty input without calling the API', async () => {
    const user = userEvent.setup()
    renderWithProviders(null, { route: '/login', routes: authRoutes })
    await user.click(await screen.findByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
    expect(screen.getByText('Password is required.')).toBeInTheDocument()
    expect(authApi.login).not.toHaveBeenCalled()
  })

  it('rejects an invalid email format', async () => {
    const user = userEvent.setup()
    renderWithProviders(null, { route: '/login', routes: authRoutes })
    await user.type(await screen.findByLabelText('Email'), 'not-an-email')
    await user.type(screen.getByLabelText('Password'), 'secret123')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
    expect(screen.queryByText('Password is required.')).not.toBeInTheDocument()
    expect(authApi.login).not.toHaveBeenCalled()
  })

  it('logs in successfully, calls the API with trimmed email and navigates home', async () => {
    const user = userEvent.setup()
    authApi.login.mockResolvedValue({ user: engineerUser })
    renderWithProviders(null, { route: '/login', routes: authRoutes })
    await user.type(await screen.findByLabelText('Email'), '  eli@example.com ')
    await user.type(screen.getByLabelText('Password'), 'secret123')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(authApi.login).toHaveBeenCalledWith({ email: 'eli@example.com', password: 'secret123' })
    expect(currentPath()).toBe('/')
  })

  it('shows the server message on a 401', async () => {
    const user = userEvent.setup()
    authApi.login.mockRejectedValue(httpError(401, 'Invalid email or password'))
    renderWithProviders(null, { route: '/login', routes: authRoutes })
    await user.type(await screen.findByLabelText('Email'), 'eli@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrongpass')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument()
    expect(currentPath()).toBe('/login')
  })

  it('disables the submit button while the request is in flight', async () => {
    const user = userEvent.setup()
    let resolve
    authApi.login.mockReturnValue(new Promise((r) => { resolve = r }))
    renderWithProviders(null, { route: '/login', routes: authRoutes })
    await user.type(await screen.findByLabelText('Email'), 'eli@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret123')
    const button = screen.getByRole('button', { name: /sign in/i })
    await user.click(button)
    await waitFor(() => expect(button).toBeDisabled())
    resolve({ user: engineerUser })
    expect(await screen.findByText('Home page')).toBeInTheDocument()
  })
})

describe('Register page', () => {
  beforeEach(() => vi.clearAllMocks())

  it('has no role field', async () => {
    renderWithProviders(null, { route: '/register', routes: authRoutes })
    await screen.findByLabelText('Full name')
    expect(screen.queryByLabelText(/role/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('validates name, email, password length and confirmation', async () => {
    const user = userEvent.setup()
    renderWithProviders(null, { route: '/register', routes: authRoutes })
    await user.click(await screen.findByRole('button', { name: /create account/i }))
    expect(await screen.findByText('Name must be at least 2 characters.')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(screen.getByText('Password must be at least 8 characters.')).toBeInTheDocument()
    expect(authApi.register).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Full name'), 'Eli')
    await user.type(screen.getByLabelText('Email'), 'eli@example.com')
    await user.type(screen.getByLabelText('Password'), 'longenough1')
    await user.type(screen.getByLabelText('Confirm password'), 'different1')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByText('Passwords do not match.')).toBeInTheDocument()
    expect(authApi.register).not.toHaveBeenCalled()
  })

  it('registers successfully without sending confirm/role and navigates home', async () => {
    const user = userEvent.setup()
    authApi.register.mockResolvedValue({ user: engineerUser })
    renderWithProviders(null, { route: '/register', routes: authRoutes })
    await user.type(await screen.findByLabelText('Full name'), ' Eli Engineer ')
    await user.type(screen.getByLabelText('Email'), 'eli@example.com')
    await user.type(screen.getByLabelText('Password'), 'longenough1')
    await user.type(screen.getByLabelText('Confirm password'), 'longenough1')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByText('Home page')).toBeInTheDocument()
    expect(authApi.register).toHaveBeenCalledWith({ name: 'Eli Engineer', email: 'eli@example.com', password: 'longenough1' })
  })

  it('shows the server message on a 409 duplicate', async () => {
    const user = userEvent.setup()
    authApi.register.mockRejectedValue(httpError(409, 'Email already registered'))
    renderWithProviders(null, { route: '/register', routes: authRoutes })
    await user.type(await screen.findByLabelText('Full name'), 'Eli Engineer')
    await user.type(screen.getByLabelText('Email'), 'eli@example.com')
    await user.type(screen.getByLabelText('Password'), 'longenough1')
    await user.type(screen.getByLabelText('Confirm password'), 'longenough1')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByText('Email already registered')).toBeInTheDocument()
    expect(currentPath()).toBe('/register')
  })
})
