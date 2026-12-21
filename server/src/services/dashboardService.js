const Incident = require('../models/Incident');
const Activity = require('../models/Activity');
const { PRIORITIES, STATUSES } = require('../utils/constants');

const DAY = 24 * 60 * 60 * 1000;
const UNRESOLVED = { $nin: ['Resolved', 'Closed'] };

async function getStats() {
  const [r] = await Incident.aggregate([
    {
      $facet: {
        total: [{ $count: 'n' }],
        byStatus: [{ $group: { _id: '$status', n: { $sum: 1 } } }],
        critical: [{ $match: { priority: 'Critical', status: UNRESOLVED } }, { $count: 'n' }],
        unassigned: [{ $match: { assignedTo: null, status: { $in: ['Open', 'In Progress'] } } }, { $count: 'n' }],
      },
    },
  ]);
  const st = Object.fromEntries(r.byStatus.map((x) => [x._id, x.n]));
  return {
    total: r.total[0]?.n || 0,
    open: st.Open || 0,
    inProgress: st['In Progress'] || 0,
    resolved: st.Resolved || 0,
    closed: st.Closed || 0,
    critical: r.critical[0]?.n || 0,
    unassigned: r.unassigned[0]?.n || 0,
  };
}

function getRecentActivity(limit) {
  return Activity.find()
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit)
    .populate('incident', 'incidentId title')
    .populate('performedBy', 'name email role');
}

async function getCharts(days) {
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = new Date(todayUtc - (days - 1) * DAY);
  const end = new Date(todayUtc + DAY);

  const trend = (field) => [
    { $match: { [field]: { $gte: start, $lt: end } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: `$${field}`, timezone: 'UTC' } }, count: { $sum: 1 } } },
  ];

  const [r] = await Incident.aggregate([
    {
      $facet: {
        priority: [{ $group: { _id: '$priority', n: { $sum: 1 } } }],
        status: [{ $group: { _id: '$status', n: { $sum: 1 } } }],
        created: trend('createdAt'),
        resolved: trend('resolvedAt'),
      },
    },
  ]);

  const toMap = (arr) => Object.fromEntries(arr.map((x) => [x._id, x.n ?? x.count]));
  const pm = toMap(r.priority);
  const sm = toMap(r.status);
  const cm = toMap(r.created);
  const rm = toMap(r.resolved);

  const dates = [];
  for (let i = 0; i < days; i++) dates.push(new Date(start.getTime() + i * DAY).toISOString().slice(0, 10));

  return {
    byPriority: PRIORITIES.map((name) => ({ name, value: pm[name] || 0 })),
    byStatus: STATUSES.map((name) => ({ name, value: sm[name] || 0 })),
    creationTrend: dates.map((date) => ({ date, count: cm[date] || 0 })),
    resolutionTrend: dates.map((date) => ({ date, count: rm[date] || 0 })),
  };
}

module.exports = { getStats, getRecentActivity, getCharts };
