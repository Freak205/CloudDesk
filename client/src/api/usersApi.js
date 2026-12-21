import api from './axiosClient'

export const listAssignable = () => api.get('/users/assignable').then((r) => r.data)
export const listUsers = (params) => api.get('/users', { params }).then((r) => r.data)
export const updateUser = (id, body) => api.put(`/users/${id}`, body).then((r) => r.data)
export const setUserStatus = (id, isActive) => api.patch(`/users/${id}/status`, { isActive }).then((r) => r.data)
export const updateProfile = (body) => api.put('/users/me/profile', body).then((r) => r.data)
