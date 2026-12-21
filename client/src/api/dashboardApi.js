import api from './axiosClient'

export const getStats = () => api.get('/dashboard/stats').then((r) => r.data)
export const getActivity = (limit = 10) => api.get('/dashboard/activity', { params: { limit } }).then((r) => r.data)
export const getCharts = (days = 14) => api.get('/dashboard/charts', { params: { days } }).then((r) => r.data)
