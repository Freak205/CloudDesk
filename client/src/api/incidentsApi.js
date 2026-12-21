import api from './axiosClient'

export const listIncidents = (params) => api.get('/incidents', { params }).then((r) => r.data)
export const getIncident = (id) => api.get(`/incidents/${id}`).then((r) => r.data)
export const createIncident = (body) => api.post('/incidents', body).then((r) => r.data)
export const updateIncident = (id, body) => api.put(`/incidents/${id}`, body).then((r) => r.data)
export const deleteIncident = (id) => api.delete(`/incidents/${id}`).then((r) => r.data)
export const getActivity = (id, params) => api.get(`/incidents/${id}/activity`, { params }).then((r) => r.data)
