const Incident = require('../models/Incident');
const User = require('../models/User');
const Comment = require('../models/Comment');
const Activity = require('../models/Activity');
const AppError = require('../utils/AppError');
const { ROLES, PRIORITIES } = require('../utils/constants');
const { buildPagination } = require('../utils/pagination');
const { findIncidentOrThrow, incidentQuery } = require('./incidentLookup');
const { recordActivities } = require('./activityService');
const { runInTransaction } = require('../utils/transaction');

const USER_REF_FIELDS = 'name email role';
const populateRefs = [
  { path: 'reportedBy', select: USER_REF_FIELDS },
  { path: 'assignedTo', select: USER_REF_FIELDS },
];

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isAdmin = (user) => user.role === ROLES.ADMIN;
const sameId = (a, b) => String(a || '') === String(b || '');

// Consistency model: every operation runs through runInTransaction. On a replica set (Atlas, dev:memory) the
// incident change and ALL its activity records commit or abort together. On a standalone mongod there are no
// transactions: the primary write happens first, then the activities; if an activity write fails a best-effort
// compensation is run (see each operation) and the request fails with HTTP 500 - never a silent success.
// NOTE: the incidentId Counter increment (Incident pre-validate hook) is deliberately OUTSIDE the transaction:
// a counter inside it would serialize all creates and abort concurrent ones. Aborted/failed creates therefore
// leave gaps in INC-numbers; ids stay unique and monotonic.

async function loadPopulated(id) {
  return Incident.findById(id).select('-__v').populate(populateRefs).lean();
}

async function findIncidentInSession(idOrCode, session) {
  const incident = await incidentQuery(idOrCode).session(session);
  if (!incident) throw AppError.notFound('Incident not found');
  return incident;
}

async function assertAssignable(userId, session = null) {
  const target = await User.findById(userId).session(session);
  if (!target) throw AppError.notFound('Assignee not found');
  if (!target.isActive) throw AppError.badRequest('Assignee account is deactivated');
  return target;
}

async function listIncidents(query, user) {
  const { page, limit, search, status, priority, category, assignedTo, sort, order } = query;
  const filter = {};
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (category) filter.category = category;
  if (assignedTo === 'me') filter.assignedTo = user._id;
  else if (assignedTo === 'unassigned') filter.assignedTo = null;
  else if (assignedTo) filter.assignedTo = assignedTo;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ title: rx }, { description: rx }, { incidentId: rx }];
  }

  const dir = order === 'asc' ? 1 : -1;
  const sortSpec = sort === 'priority' ? { priorityRank: dir, createdAt: -1, _id: -1 } : { [sort]: dir, _id: dir };

  const [incidents, total] = await Promise.all([
    Incident.find(filter)
      .select('-__v')
      .sort(sortSpec)
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(populateRefs)
      .lean(),
    Incident.countDocuments(filter),
  ]);
  return { incidents, pagination: buildPagination({ page, limit }, total) };
}

async function createIncident(body, user) {
  if (body.assignedTo !== undefined && !isAdmin(user)) {
    throw AppError.forbidden('Only admins can assign incidents');
  }

  const created = await runInTransaction(async (session, onRollback) => {
    let assignee = null;
    if (body.assignedTo) assignee = await assertAssignable(body.assignedTo, session);

    const doc = new Incident({
      title: body.title,
      description: body.description,
      category: body.category,
      ...(body.priority && { priority: body.priority }),
      reportedBy: user._id,
      assignedTo: assignee ? assignee._id : null,
    });
    await doc.save({ session });
    onRollback(() => Incident.deleteOne({ _id: doc._id }));

    const entries = [
      {
        incident: doc,
        performedBy: user,
        action: 'incident_created',
        description: `Incident ${doc.incidentId} created by ${user.name}`,
        newValue: { title: doc.title, priority: doc.priority, category: doc.category },
      },
    ];
    if (assignee) {
      entries.push({
        incident: doc,
        performedBy: user,
        action: 'assignment_changed',
        description: `Assigned to ${assignee.name}`,
        previousValue: null,
        newValue: assignee.name,
      });
    }
    await recordActivities(entries, session);
    return doc;
  });
  return loadPopulated(created._id);
}

async function getIncident(idOrCode) {
  const found = await findIncidentOrThrow(idOrCode);
  return loadPopulated(found._id);
}

async function updateIncident(idOrCode, body, user) {
  const id = await runInTransaction((session, onRollback) => applyUpdate(idOrCode, body, user, session, onRollback));
  return loadPopulated(id);
}

// Runs inside runInTransaction; may be re-run by the driver, so all state is read here, not captured outside.
async function applyUpdate(idOrCode, body, user, session, onRollback) {
  const incident = await findIncidentInSession(idOrCode, session);

  if (!isAdmin(user) && !sameId(incident.assignedTo, user._id)) {
    throw AppError.forbidden('You can only update incidents assigned to you');
  }

  const before = {
    title: incident.title,
    description: incident.description,
    category: incident.category,
    priority: incident.priority,
    status: incident.status,
    resolutionDetails: incident.resolutionDetails || '',
  };

  // Raw snapshot used to undo the change on a standalone DB if the audit write fails.
  const snapshot = {
    title: incident.title,
    description: incident.description,
    category: incident.category,
    priority: incident.priority,
    priorityRank: PRIORITIES.indexOf(incident.priority) + 1,
    status: incident.status,
    assignedTo: incident.assignedTo,
    resolutionDetails: incident.resolutionDetails || '',
    resolvedAt: incident.resolvedAt || null,
    updatedAt: incident.updatedAt,
  };

  // Assignment
  let assignmentChange = null;
  if (body.assignedTo !== undefined && !sameId(body.assignedTo, incident.assignedTo)) {
    if (!isAdmin(user)) throw AppError.forbidden('Only admins can change the assignee');
    const prev = incident.assignedTo ? await User.findById(incident.assignedTo).session(session) : null;
    const next = body.assignedTo ? await assertAssignable(body.assignedTo, session) : null;
    incident.assignedTo = next ? next._id : null;
    assignmentChange = { prev: prev ? prev.name : null, next: next ? next.name : null };
  }

  // Entering Resolved/Closed from an open state needs details written in this request; details left over
  // from an earlier resolution (before a reopen) must not satisfy the new one.
  const enteringClosed =
    ['Resolved', 'Closed'].includes(body.status) && !['Resolved', 'Closed'].includes(before.status);
  if (enteringClosed && !(body.resolutionDetails || '').trim()) {
    throw AppError.badRequest('Resolution details are required when status is Resolved or Closed', [
      { path: 'resolutionDetails', message: 'Resolution details are required when status is Resolved or Closed' },
    ]);
  }

  for (const f of ['title', 'description', 'category', 'priority', 'status', 'resolutionDetails']) {
    if (body[f] !== undefined && body[f] !== before[f]) incident[f] = body[f];
  }

  try {
    await incident.save({ session });
  } catch (err) {
    if (err.name === 'ValidationError' && err.errors?.resolutionDetails) {
      throw AppError.badRequest('Resolution details are required when status is Resolved or Closed', [
        { path: 'resolutionDetails', message: err.errors.resolutionDetails.message },
      ]);
    }
    throw err;
  }

  onRollback(() => Incident.updateOne({ _id: incident._id }, { $set: snapshot }, { timestamps: false }));

  const after = {
    title: incident.title,
    description: incident.description,
    category: incident.category,
    priority: incident.priority,
    status: incident.status,
    resolutionDetails: incident.resolutionDetails || '',
  };

  const base = { incident, performedBy: user };
  const entries = [];
  const statusChanged = before.status !== after.status;

  if (before.priority !== after.priority) {
    entries.push({
      ...base,
      action: 'priority_changed',
      description: `Priority changed from ${before.priority} to ${after.priority}`,
      previousValue: before.priority,
      newValue: after.priority,
    });
  }
  if (statusChanged) {
    const resolved = after.status === 'Resolved';
    entries.push({
      ...base,
      action: resolved ? 'incident_resolved' : 'status_changed',
      description: resolved
        ? `Incident resolved (status changed from ${before.status} to ${after.status})`
        : `Status changed from ${before.status} to ${after.status}`,
      previousValue: before.status,
      newValue: after.status,
    });
  }
  if (assignmentChange) {
    const { prev, next } = assignmentChange;
    entries.push({
      ...base,
      action: 'assignment_changed',
      description: next
        ? `Assignment changed from ${prev || 'Unassigned'} to ${next}`
        : `Unassigned (previously ${prev})`,
      previousValue: prev,
      newValue: next,
    });
  }
  const changedFields = ['title', 'description', 'category', 'resolutionDetails'].filter((f) => {
    if (before[f] === after[f]) return false;
    // Resolution details written together with a status change are covered by the status activity.
    return !(f === 'resolutionDetails' && statusChanged);
  });
  if (changedFields.length) {
    entries.push({
      ...base,
      action: 'incident_updated',
      description: `Updated ${changedFields.join(', ')}`,
      previousValue: Object.fromEntries(changedFields.map((f) => [f, before[f]])),
      newValue: Object.fromEntries(changedFields.map((f) => [f, after[f]])),
    });
  }

  await recordActivities(entries, session);
  return incident._id;
}

async function deleteIncident(idOrCode) {
  // Atomic cascade on a replica set. On a standalone DB it is an ordered, non-atomic cascade (children first,
  // incident last) and a mid-way failure cannot be compensated (deleted children cannot be restored) - the
  // request fails with the raw error and a retry completes the delete.
  await runInTransaction(async (session) => {
    const incident = await findIncidentInSession(idOrCode, session);
    await Comment.deleteMany({ incident: incident._id }).session(session);
    await Activity.deleteMany({ incident: incident._id }).session(session);
    await incident.deleteOne({ session });
  });
}

module.exports = { listIncidents, createIncident, getIncident, updateIncident, deleteIncident };
