const express = require('express');
const { protect, requireAdmin } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validationMiddleware');
const { profileLimiter } = require('../middleware/rateLimiters');
const c = require('../controllers/userController');
const v = require('../validators/userValidators');

const router = express.Router();
router.use(protect);

// Static paths first so they are never captured by '/:id'.
router.get('/assignable', c.assignable);
router.put('/me/profile', profileLimiter, validate({ body: v.profileBody }), c.updateProfile);

router.get('/', requireAdmin, validate({ query: v.listQuery }), c.list);
router.get('/:id', requireAdmin, validate({ params: v.idParams }), c.getOne);
router.put('/:id', requireAdmin, validate({ params: v.idParams, body: v.updateUserBody }), c.update);
router.patch('/:id/status', requireAdmin, validate({ params: v.idParams, body: v.statusBody }), c.setStatus);

module.exports = router;
