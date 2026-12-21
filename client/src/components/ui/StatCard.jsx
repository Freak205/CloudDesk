export default function StatCard({ label, value, icon: Icon, tone = 'indigo', loading }) {
  const tones = {
    indigo: 'bg-indigo-50 text-indigo-600',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    red: 'bg-red-50 text-red-600',
    slate: 'bg-slate-100 text-slate-600',
  }
  return (
    <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 xl:p-4 shadow-sm">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}>
        {Icon && <Icon className="h-5 w-5" aria-hidden="true" />}
      </div>
      <div className="min-w-0">
        <p className="whitespace-nowrap text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        {loading ? (
          <div className="mt-1.5 h-7 w-12 animate-pulse rounded bg-slate-200" aria-hidden="true" />
        ) : (
          <p className="text-2xl font-semibold text-slate-900">{value ?? '—'}</p>
        )}
      </div>
    </div>
  )
}
