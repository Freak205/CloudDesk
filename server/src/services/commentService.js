const Comment = require('../models/Comment');
const { incidentQuery } = require('./incidentLookup');
const AppError = require('../utils/AppError');
const { recordActivities } = require('./activityService');
const { runInTransaction } = require('../utils/transaction');

const USER_REF = 'name email role';

// Comment + its audit record are atomic on a replica set; on a standalone DB the comment is deleted again
// (best effort) if the audit record cannot be written, and the request fails.
async function addComment(idOrCode, content, user) {
  const comment = await runInTransaction(async (session, onRollback) => {
    // Re-read inside the transaction: the driver may re-run this callback.
    const incident = await incidentQuery(idOrCode).session(session);
    if (!incident) throw AppError.notFound('Incident not found');
    const [created] = await Comment.create([{ incident: incident._id, author: user._id, content }], { session });
    onRollback(() => Comment.deleteOne({ _id: created._id }));
    await recordActivities(
      [
        {
          incident,
          performedBy: user,
          action: 'comment_added',
          description: 'Comment added',
          newValue: content.length > 100 ? `${content.slice(0, 100)}...` : content,
        },
      ],
      session
    );
    return created;
  });
  await comment.populate('author', USER_REF);
  return comment;
}

module.exports = { addComment };
