const { z } = require('zod');

const MAX_LIMIT = 100;

// Reusable zod fragment: parses ?page=&limit= strings strictly, with safe bounds.
// Strict positive decimal integers only: z.coerce.number() would also accept '0x10', '1e2', '+12' and ' 5 '.
const positiveInt = (label) =>
  z
    .string({ error: `${label} must be a positive whole number` })
    .regex(/^[1-9]\d*$/, `${label} must be a positive whole number`)
    .transform(Number)
    .pipe(z.number().int(`${label} must be a positive whole number`));

const paginationShape = {
  page: positiveInt('page').pipe(z.number().min(1)).default(1),
  limit: positiveInt('limit').pipe(z.number().min(1).max(MAX_LIMIT)).default(10),
};

function buildPagination({ page, limit }, total) {
  return { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) };
}

module.exports = { paginationShape, buildPagination, MAX_LIMIT };
