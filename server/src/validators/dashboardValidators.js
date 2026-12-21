const { z } = require('zod');

const activityQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) });
const chartsQuery = z.object({ days: z.coerce.number().int().min(7).max(90).default(14) });

module.exports = { activityQuery, chartsQuery };
