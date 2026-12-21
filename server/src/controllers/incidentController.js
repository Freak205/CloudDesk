const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/incidentService');

const list = asyncHandler(async (req, res) => {
  res.json(await service.listIncidents(req.validated.query, req.user));
});

const create = asyncHandler(async (req, res) => {
  const incident = await service.createIncident(req.validated.body, req.user);
  res.status(201).json({ incident });
});

const getOne = asyncHandler(async (req, res) => {
  res.json({ incident: await service.getIncident(req.validated.params.id) });
});

const update = asyncHandler(async (req, res) => {
  const incident = await service.updateIncident(req.validated.params.id, req.validated.body, req.user);
  res.json({ incident });
});

const remove = asyncHandler(async (req, res) => {
  await service.deleteIncident(req.validated.params.id);
  res.json({ message: 'Incident deleted' });
});

module.exports = { list, create, getOne, update, remove };
