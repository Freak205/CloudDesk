const Comment = require('../models/Comment');
const Activity = require('../models/Activity');
const asyncHandler = require('../utils/asyncHandler');
const { buildPagination } = require('../utils/pagination');
const { findIncidentOrThrow } = require('../services/incidentLookup');
const commentService = require('../services/commentService');

const USER_REF = 'name email role';

const listComments = asyncHandler(async (req, res) => {
  const incident = await findIncidentOrThrow(req.validated.params.id);
  const { page, limit } = req.validated.query;
  const filter = { incident: incident._id };
  const [comments, total] = await Promise.all([
    Comment.find(filter).sort({ createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).populate('author', USER_REF),
    Comment.countDocuments(filter),
  ]);
  res.json({ comments, pagination: buildPagination({ page, limit }, total) });
});

const addComment = asyncHandler(async (req, res) => {
  const comment = await commentService.addComment(req.validated.params.id, req.validated.body.content, req.user);
  res.status(201).json({ comment });
});

const listActivity = asyncHandler(async (req, res) => {
  const incident = await findIncidentOrThrow(req.validated.params.id);
  const { page, limit } = req.validated.query;
  const filter = { incident: incident._id };
  const [activities, total] = await Promise.all([
    Activity.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('performedBy', USER_REF),
    Activity.countDocuments(filter),
  ]);
  res.json({ activities, pagination: buildPagination({ page, limit }, total) });
});

module.exports = { listComments, addComment, listActivity };
