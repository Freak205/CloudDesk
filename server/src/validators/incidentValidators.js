const { z } = require('zod');
const { PRIORITIES, STATUSES, CATEGORIES } = require('../utils/constants');
const { paginationShape } = require('../utils/pagination');
const { objectIdSchema } = require('../middleware/validationMiddleware');

const title = z.string().trim().min(3, 'Title must be at least 3 characters').max(150, 'Title must be at most 150 characters');
const description = z
  .string()
  .trim()
  .min(10, 'Description must be at least 10 characters')
  .max(5000, 'Description must be at most 5000 characters');
const category = z.enum(CATEGORIES);
const priority = z.enum(PRIORITIES);
const status = z.enum(STATUSES);
const resolutionDetails = z.string().trim().max(2000, 'Resolution details must be at most 2000 characters');
const assignee = objectIdSchema.nullable();

// :id is either a Mongo ObjectId or INC-0001; the lookup service does the final format check.
const idParams = z.object({ id: z.string().trim().min(1).max(40) }).strict();

const createBody = z.strictObject({
  title,
  description,
  category,
  priority: priority.optional(),
  assignedTo: assignee.optional(),
});

const updateBody = z.strictObject({
  title: title.optional(),
  description: description.optional(),
  category: category.optional(),
  priority: priority.optional(),
  status: status.optional(),
  resolutionDetails: resolutionDetails.optional(),
  assignedTo: assignee.optional(),
});

// Strict: unknown / bracket-style keys such as status[$ne] are rejected, and every value is a plain string.
const listQuery = z.strictObject({
  ...paginationShape,
  search: z.string().trim().max(100).optional(),
  status: status.optional(),
  priority: priority.optional(),
  category: category.optional(),
  assignedTo: z.union([z.literal('me'), z.literal('unassigned'), objectIdSchema]).optional(),
  sort: z.enum(['createdAt', 'updatedAt', 'priority']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
});

module.exports = { idParams, createBody, updateBody, listQuery };
