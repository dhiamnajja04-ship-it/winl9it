const express = require('express');
const validateObjectId = require('../middlewares/validateObjectId');
const { requireUser } = require('../middlewares/identity');
const c = require('../controllers/notification.controller');

const router = express.Router();

router.use(requireUser); // toutes les routes : utilisateur connecté, et seulement ses notifications

// Routes fixes avant /:id, sinon « unread-count » serait pris pour un id
router.get('/', c.list);
router.get('/unread-count', c.unreadCount);
router.patch('/read-all', c.readAll);

router.get('/:id', validateObjectId, c.getOne);
router.patch('/:id/read', validateObjectId, c.markRead);
router.delete('/:id', validateObjectId, c.remove);

module.exports = router;
