import { Loader2 } from 'lucide-react'

export default function Spinner({ size = 'md', label = 'Loading', className = '' }) {
  const s = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-8 w-8' : 'h-6 w-6'
  return (
    <span role="status" className={`inline-flex items-center justify-center text-indigo-600 ${className}`}>
      <Loader2 className={`${s} animate-spin`} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  )
}

export function PageSpinner({ label = 'Loading' }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50">
      <Spinner size="lg" label={label} />
    </div>
  )
}

export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded bg-slate-200/70 ${className}`} aria-hidden="true" />
}

export function SectionLoader({ height = 'h-48' }) {
  return (
    <div className={`flex ${height} items-center justify-center`}>
      <Spinner label="Loading" />
    </div>
  )
}
