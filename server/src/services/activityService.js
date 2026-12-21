const Activity = require('../models/Activity');
const AppError = require('../utils/AppError');

const AUDIT_FAILURE_MESSAGE = 'The change could not be fully recorded. Please verify and retry.';

// Single place that writes activity records. Callers pass plain values; incident may be an id or doc.
// `session` (optional) enrols the write in the caller's transaction.
async function recordActivity({ incident, performedBy, action, description, previousValue = null, newValue = null }, session = null) {
  const [created] = await Activity.create(
    [
      {
        incident: incident._id || incident,
        performedBy: performedBy._id || performedBy,
        action,
        description,
        previousValue,
        newValue,
      },
    ],
    { session }
  );
  return created;
}

// Writes the REQUIRED audit records in order. Activity is an audit feature, so a failure is never swallowed:
// it surfaces as a 500 (and, inside a transaction, aborts it; in the standalone fallback the caller's
// compensations run). Transient transaction errors are passed through untouched so the driver can retry.
async function recordActivities(entries, session = null) {
  for (const entry of entries) {
    try {
      await recordActivity(entry, session);
    } catch (err) {
      if (session && typeof err.hasErrorLabel === 'function' && err.hasErrorLabel('TransientTransactionError')) throw err;
      if (process.env.NODE_ENV !== 'test') console.error('[activity] audit record failed:', err);
      throw new AppError(AUDIT_FAILURE_MESSAGE, 500);
    }
  }
}

module.exports = { recordActivity, recordActivities, AUDIT_FAILURE_MESSAGE };
