import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { PRIORITIES, PRIORITY_STYLES, STATUS_STYLES, STATUSES } from '../../utils/constants'
import { shortDay } from '../../utils/format'

const tooltipStyle = { borderRadius: 8, border: '1px solid #e2e8f0', fontSize: 12 }

const byOrder = (order) => (data) => [...data].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
const sortStatuses = byOrder(STATUSES)
const sortPriorities = byOrder(PRIORITIES)

export function StatusChart({ data: raw }) {
  const data = sortStatuses(raw)
  const total = data.reduce((sum, d) => sum + d.value, 0)
  return (
    <div className="relative h-64" role="img" aria-label="Incidents by status">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2} stroke="none">
            {data.map((d) => <Cell key={d.name} fill={STATUS_STYLES[d.name]?.hex || '#cbd5e1'} />)}
          </Pie>
          <Tooltip contentStyle={tooltipStyle} />
          <Legend iconType="circle" itemSorter={null} wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute left-1/2 top-[40%] -translate-x-1/2 -translate-y-1/2 text-center">
        <p className="text-xl font-semibold text-slate-900">{total}</p>
        <p className="text-[10px] uppercase tracking-wide text-slate-500">Total</p>
      </div>
    </div>
  )
}

export function PriorityChart({ data: raw }) {
  const data = sortPriorities(raw)
  return (
    <div className="h-64" role="img" aria-label="Incidents by priority">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: '#f1f5f9' }} />
          <Bar dataKey="value" name="Incidents" radius={[4, 4, 0, 0]} maxBarSize={48}>
            {data.map((d) => <Cell key={d.name} fill={PRIORITY_STYLES[d.name]?.hex || '#cbd5e1'} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export function TrendChart({ creation, resolution }) {
  const resMap = new Map(resolution.map((r) => [r.date, r.count]))
  const data = creation.map((c) => ({ date: c.date, Created: c.count, Resolved: resMap.get(c.date) ?? 0 }))
  return (
    <div className="h-72" role="img" aria-label="Incidents created versus resolved over time">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="date" tickFormatter={shortDay} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} labelFormatter={shortDay} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="Created" stroke="#6366f1" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
          <Line type="monotone" dataKey="Resolved" stroke="#10b981" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
