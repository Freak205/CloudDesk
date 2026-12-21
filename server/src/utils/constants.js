// Single source of truth for enum values shared by models, validators and the client docs.
const ROLES = Object.freeze({ ADMIN: 'admin', ENGINEER: 'engineer' });
const PRIORITIES = Object.freeze(['Low', 'Medium', 'High', 'Critical']);
const STATUSES = Object.freeze(['Open', 'In Progress', 'Resolved', 'Closed']);
const CATEGORIES = Object.freeze([
  'Infrastructure',
  'Networking',
  'Database',
  'Application',
  'Security',
  'Other',
]);
const ACTIVITY_ACTIONS = Object.freeze([
  'incident_created',
  'incident_updated',
  'status_changed',
  'priority_changed',
  'assignment_changed',
  'comment_added',
  'incident_resolved',
]);

module.exports = {
  ROLES,
  ROLE_VALUES: Object.freeze(Object.values(ROLES)),
  PRIORITIES,
  STATUSES,
  CATEGORIES,
  ACTIVITY_ACTIONS,
};
