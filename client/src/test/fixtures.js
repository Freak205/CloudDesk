// Fixtures shaped exactly like docs/api-contract.md
export const adminUser = {
  _id: 'u_admin',
  name: 'Ada Admin',
  email: 'ada@example.com',
  role: 'admin',
  isActive: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
}
export const engineerUser = {
  _id: 'u_eng1',
  name: 'Eli Engineer',
  email: 'eli@example.com',
  role: 'engineer',
  isActive: true,
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
}
export const otherEngineer = {
  _id: 'u_eng2',
  name: 'Olga Operator',
  email: 'olga@example.com',
  role: 'engineer',
  isActive: false,
  createdAt: '2026-01-03T10:00:00.000Z',
  updatedAt: '2026-01-03T10:00:00.000Z',
}

export const ref = (u) => ({ _id: u._id, name: u.name, email: u.email, role: u.role })

export const incident = (over = {}) => ({
  _id: 'inc_1',
  incidentId: 'INC-0001',
  title: 'Database connection pool exhausted',
  description: 'Primary database refuses new connections during peak load.',
  priority: 'High',
  status: 'Open',
  category: 'Database',
  reportedBy: ref(adminUser),
  assignedTo: ref(engineerUser),
  resolutionDetails: '',
  resolvedAt: null,
  createdAt: '2026-02-01T09:00:00.000Z',
  updatedAt: '2026-02-01T09:30:00.000Z',
  ...over,
})

export const incidents = [
  incident(),
  incident({ _id: 'inc_2', incidentId: 'INC-0002', title: 'VPN tunnel flapping', priority: 'Critical', status: 'In Progress', category: 'Networking', assignedTo: null }),
  incident({ _id: 'inc_3', incidentId: 'INC-0003', title: 'Disk usage warning on node-7', priority: 'Low', status: 'Resolved', category: 'Infrastructure', resolutionDetails: 'Rotated logs.', resolvedAt: '2026-02-02T09:00:00.000Z' }),
]

export const pagination = (over = {}) => ({ page: 1, limit: 10, total: 3, pages: 1, ...over })
export const incidentList = (over = {}) => ({ incidents, pagination: pagination(), ...over })

export const comments = [
  { _id: 'c_1', incident: 'inc_1', author: ref(adminUser), content: 'Investigating the pool settings.', createdAt: '2026-02-01T10:00:00.000Z', updatedAt: '2026-02-01T10:00:00.000Z' },
  { _id: 'c_2', incident: 'inc_1', author: ref(engineerUser), content: 'Raised max connections to 200.', createdAt: '2026-02-01T11:00:00.000Z', updatedAt: '2026-02-01T11:00:00.000Z' },
]

export const activities = [
  {
    _id: 'a_1',
    incident: { _id: 'inc_1', incidentId: 'INC-0001', title: 'Database connection pool exhausted' },
    performedBy: ref(adminUser),
    action: 'status_changed',
    description: 'changed status from Open to In Progress',
    previousValue: 'Open',
    newValue: 'In Progress',
    createdAt: '2026-02-01T12:00:00.000Z',
  },
  {
    _id: 'a_2',
    incident: { _id: 'inc_1', incidentId: 'INC-0001', title: 'Database connection pool exhausted' },
    performedBy: ref(engineerUser),
    action: 'comment_added',
    description: 'added a comment',
    previousValue: null,
    newValue: null,
    createdAt: '2026-02-01T13:00:00.000Z',
  },
]

export const stats = { total: 42, open: 11, inProgress: 7, resolved: 20, closed: 4, critical: 3, unassigned: 5 }

export const charts = {
  byPriority: [
    { name: 'Low', value: 5 },
    { name: 'Medium', value: 20 },
    { name: 'High', value: 12 },
    { name: 'Critical', value: 5 },
  ],
  byStatus: [
    { name: 'Open', value: 11 },
    { name: 'In Progress', value: 7 },
    { name: 'Resolved', value: 20 },
    { name: 'Closed', value: 4 },
  ],
  creationTrend: [
    { date: '2026-02-01', count: 2 },
    { date: '2026-02-02', count: 3 },
  ],
  resolutionTrend: [
    { date: '2026-02-01', count: 1 },
    { date: '2026-02-02', count: 2 },
  ],
}

// Axios-style error helpers
export const httpError = (status, message, extra = {}) => {
  const e = new Error(message || `HTTP ${status}`)
  e.response = { status, data: { message, ...extra } }
  return e
}
export const networkError = () => new Error('Network Error')
