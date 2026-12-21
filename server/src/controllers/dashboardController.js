const asyncHandler = require('../utils/asyncHandler');
const dashboardService = require('../services/dashboardService');

const stats = asyncHandler(async (_req, res) => {
  res.json({ stats: await dashboardService.getStats() });
});
const activity = asyncHandler(async (req, res) => {
  res.json({ activities: await dashboardService.getRecentActivity(req.validated.query.limit) });
});
const charts = asyncHandler(async (req, res) => {
  res.json(await dashboardService.getCharts(req.validated.query.days));
});

module.exports = { stats, activity, charts };
