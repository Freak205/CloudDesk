import { useId } from 'react'

const base =
  'block w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500'
const ok = 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-500/30'
const bad = 'border-red-400 focus:border-red-500 focus:ring-red-500/30'

function Wrapper({ id, label, error, hint, required, children }) {
  return (
    <div>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
          {label}
          {required && <span className="text-red-500" aria-hidden="true"> *</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs font-medium text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function aria(id, error) {
  return { 'aria-invalid': error ? true : undefined, 'aria-describedby': error ? `${id}-error` : undefined }
}

export function Input({ label, error, hint, className = '', required, ...props }) {
  const id = useId()
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} required={required}>
      <input id={id} required={required} className={`${base} ${error ? bad : ok} ${className}`} {...aria(id, error)} {...props} />
    </Wrapper>
  )
}

export function Textarea({ label, error, hint, className = '', rows = 4, required, ...props }) {
  const id = useId()
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} required={required}>
      <textarea id={id} rows={rows} required={required} className={`${base} ${error ? bad : ok} ${className}`} {...aria(id, error)} {...props} />
    </Wrapper>
  )
}

/** options: array of strings or { value, label } */
export function Select({ label, error, hint, options = [], placeholder, className = '', required, ...props }) {
  const id = useId()
  return (
    <Wrapper id={id} label={label} error={error} hint={hint} required={required}>
      <select id={id} required={required} className={`${base} ${error ? bad : ok} ${className}`} {...aria(id, error)} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => {
          const opt = typeof o === 'string' ? { value: o, label: o } : o
          return (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          )
        })}
      </select>
    </Wrapper>
  )
}
