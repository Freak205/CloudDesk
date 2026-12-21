const { z } = require('zod');
const { paginationShape } = require('../utils/pagination');

const idParams = z.object({ id: z.string().min(1) });

const listQuery = z.object({
  page: paginationShape.page,
  limit: paginationShape.limit.default(50),
});

const createCommentBody = z.strictObject({
  content: z.string({ error: 'Content is required' }).trim().min(1, 'Content must not be empty').max(2000, 'Content must be at most 2000 characters'),
});

module.exports = { idParams, listQuery, createCommentBody };
