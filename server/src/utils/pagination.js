const { z } = require('zod');

const MAX_LIMIT = 100;

// Reusable zod fragment: coerces ?page=&limit= strings, with safe bounds.
const paginationShape = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(10),
};

function buildPagination({ page, limit }, total) {
  return { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

module.exports = { paginationShape, buildPagination, MAX_LIMIT };
