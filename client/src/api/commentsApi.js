import api from './axiosClient'

export const listComments = (incidentId, params) =>
  api.get(`/incidents/${incidentId}/comments`, { params }).then((r) => r.data)
export const addComment = (incidentId, content) =>
  api.post(`/incidents/${incidentId}/comments`, { content }).then((r) => r.data)
