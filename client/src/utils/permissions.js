import { ROLES } from './constants'

export const isAdmin = (user) => user?.role === ROLES.ADMIN

export function canEditIncident(user, incident) {
  if (!user || !incident) return false
  if (isAdmin(user)) return true
  return incident.assignedTo?._id === user._id
}
