const express = require('express');
const { protect, requireAdmin } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validationMiddleware');
const { idParams, createBody, updateBody, listQuery } = require('../validators/incidentValidators');
const ctrl = require('../controllers/incidentController');

const router = express.Router();

router.use(protect);

router.get('/', validate({ query: listQuery }), ctrl.list);
router.post('/', validate({ body: createBody }), ctrl.create);
router.get('/:id', validate({ params: idParams }), ctrl.getOne);
router.put('/:id', validate({ params: idParams, body: updateBody }), ctrl.update);
router.delete('/:id', requireAdmin, validate({ params: idParams }), ctrl.remove);

module.exports = router;
