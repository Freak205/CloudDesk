const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validationMiddleware');
const c = require('../controllers/dashboardController');
const v = require('../validators/dashboardValidators');

const router = express.Router();
router.use(protect);

router.get('/stats', c.stats);
router.get('/activity', validate({ query: v.activityQuery }), c.activity);
router.get('/charts', validate({ query: v.chartsQuery }), c.charts);

module.exports = router;
