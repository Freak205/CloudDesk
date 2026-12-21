import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as dashboardApi from '../api/dashboardApi'
import * as incidentsApi from '../api/incidentsApi'
import Dashboard from '../pages/Dashboard'
import { renderWithProviders } from './utils'
import { adminUser, stats, charts, activities, incidentList, pagination, httpError } from './fixtures'

vi.mock('../api/authApi')
vi.mock('../api/dashboardApi')
vi.mock('../api/incidentsApi')
// Recharts needs real layout (ResizeObserver + element sizes) that jsdom cannot provide, so the
// chart components are replaced with light stand-ins that expose the data they were given.
vi.mock('../components/dashboard/Charts', () => ({
  StatusChart: ({ data }) => <div aria-label="status chart">{data.map((d) => `${d.name}:${d.value}`).join(',')}</div>,
  PriorityChart: ({ data }) => <div aria-label="priority chart">{data.map((d) => `${d.name}:${d.value}`).join(',')}</div>,
  TrendChart: ({ creation }) => <div aria-label="trend chart">{creation.length} points</div>,
}))

const render = () => renderWithProviders(<Dashboard />, { user: adminUser })
const statValue = (label) => within(screen.getByRole('region', { name: 'Key metrics' })).getByText(label).parentElement.querySelector('p:last-child')

describe('Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    dashboardApi.getStats.mockResolvedValue({ stats })
    dashboardApi.getCharts.mockResolvedValue(charts)
    dashboardApi.getActivity.mockResolvedValue({ activities })
    incidentsApi.listIncidents.mockResolvedValue(incidentList())
  })

  it('shows loading placeholders before data arrives', async () => {
    dashboardApi.getStats.mockReturnValue(new Promise(() => {}))
    dashboardApi.getCharts.mockReturnValue(new Promise(() => {}))
    dashboardApi.getActivity.mockReturnValue(new Promise(() => {}))
    incidentsApi.listIncidents.mockReturnValue(new Promise(() => {}))
    render()
    expect((await screen.findAllByRole('status', { name: '' })).length).toBeGreaterThan(0)
    expect(screen.queryByText('42')).not.toBeInTheDocument()
  })

  it('renders stat cards, charts, recent incidents and activity', async () => {
    render()
    expect(await screen.findByText('42')).toBeInTheDocument()
    expect(statValue('Total incidents')).toHaveTextContent('42')
    expect(statValue('Open')).toHaveTextContent('11')
    expect(statValue('In progress')).toHaveTextContent('7')
    expect(statValue('Resolved')).toHaveTextContent('20')
    expect(statValue('Critical (active)')).toHaveTextContent('3')
    expect(screen.getByText(/5 unassigned incidents waiting/i)).toBeInTheDocument()

    expect(await screen.findByLabelText('status chart')).toHaveTextContent('Open:11')
    expect(screen.getByLabelText('priority chart')).toHaveTextContent('Critical:5')
    expect(screen.getByLabelText('trend chart')).toHaveTextContent('2 points')

    expect(await screen.findByText('Disk usage warning on node-7')).toBeInTheDocument()
    expect(await screen.findByText('changed status from Open to In Progress')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'INC-0001' }).length).toBeGreaterThan(0)
    expect(incidentsApi.listIncidents).toHaveBeenCalledWith(expect.objectContaining({ limit: 5 }))
    expect(dashboardApi.getActivity).toHaveBeenCalledWith(10)
  })

  it('shows an error state with retry when stats fail', async () => {
    const u = userEvent.setup()
    dashboardApi.getStats.mockRejectedValueOnce(httpError(500, 'Stats unavailable'))
    render()
    expect(await screen.findByText('Stats unavailable')).toBeInTheDocument()
    await u.click(screen.getByRole('button', { name: /retry/i }))
    expect(await screen.findByText('42')).toBeInTheDocument()
    expect(dashboardApi.getStats).toHaveBeenCalledTimes(2)
  })

  it('shows empty states when there is no data', async () => {
    dashboardApi.getStats.mockResolvedValue({ stats: { total: 0, open: 0, inProgress: 0, resolved: 0, closed: 0, critical: 0, unassigned: 0 } })
    dashboardApi.getCharts.mockResolvedValue({
      byPriority: charts.byPriority.map((d) => ({ ...d, value: 0 })),
      byStatus: charts.byStatus.map((d) => ({ ...d, value: 0 })),
      creationTrend: [{ date: '2026-02-01', count: 0 }],
      resolutionTrend: [{ date: '2026-02-01', count: 0 }],
    })
    dashboardApi.getActivity.mockResolvedValue({ activities: [] })
    incidentsApi.listIncidents.mockResolvedValue({ incidents: [], pagination: pagination({ total: 0, pages: 0 }) })
    render()
    expect(await screen.findByText('No activity yet')).toBeInTheDocument()
    expect(screen.getByText('Newly created incidents will be listed here.')).toBeInTheDocument()
    expect(screen.getByText('No activity in this period')).toBeInTheDocument()
    expect(screen.getAllByText('No incidents yet').length).toBeGreaterThanOrEqual(2)
    expect(screen.queryByText(/unassigned incident/i)).not.toBeInTheDocument()
    expect(statValue('Total incidents')).toHaveTextContent('0')
    expect(within(screen.getByRole('region', { name: 'Key metrics' })).queryByRole('alert')).not.toBeInTheDocument()
  })
})
