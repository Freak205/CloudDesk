const Incident = require('../models/Incident');
const AppError = require('../utils/AppError');
const { isObjectId } = require('../middleware/validationMiddleware');

const INCIDENT_CODE = /^INC-\d{4,}$/i;

// Resolve an incident by Mongo _id or public incidentId (e.g. INC-0007). Returns a Mongoose doc (query).
function incidentQuery(idOrCode) {
  const value = String(idOrCode);
  if (isObjectId(value)) return Incident.findById(value);
  if (INCIDENT_CODE.test(value)) return Incident.findOne({ incidentId: value.toUpperCase() });
  throw AppError.badRequest('Invalid incident id');
}

async function findIncidentOrThrow(idOrCode) {
  const incident = await incidentQuery(idOrCode);
  if (!incident) throw AppError.notFound('Incident not found');
  return incident;
}

module.exports = { findIncidentOrThrow, incidentQuery, INCIDENT_CODE };
