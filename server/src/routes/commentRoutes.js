const express = require('express');
const { protect } = require('../middleware/authMiddleware');
const { validate } = require('../middleware/validationMiddleware');
const c = require('../controllers/commentController');
const v = require('../validators/commentValidators');

const router = express.Router();
router.use(protect);

router.get('/:id/comments', validate({ params: v.idParams, query: v.listQuery }), c.listComments);
router.post('/:id/comments', validate({ params: v.idParams, body: v.createCommentBody }), c.addComment);
router.get('/:id/activity', validate({ params: v.idParams, query: v.listQuery }), c.listActivity);

module.exports = router;
