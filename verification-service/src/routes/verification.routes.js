const express = require('express');
const validateObjectId = require('../middlewares/validateObjectId');
const { requireUser } = require('../middlewares/identity');
const c = require('../controllers/verification.controller');
const d = require('../controllers/discussion.controller');

const router = express.Router();

router.use(requireUser); // toutes les routes : utilisateur connecté (la gateway exige aussi un token pour lire)

router.route('/').get(c.list).post(c.create);

// Discussion : routes fixes avant /:id, sinon « conversations » serait pris pour un id
router.post('/presence', d.presence);
router.get('/conversations', d.conversations);

// Une demande précise : le demandeur, un MODERATOR ou un ADMIN (loadRequest)
const load = [validateObjectId, c.loadRequest];
router.route('/:id').get(load, c.getOne).put(load, c.update).delete(load, c.remove);
router.patch('/:id/status', load, c.changeStatus); // décision : MODERATOR, ADMIN
router.get('/:id/history', load, c.history);

// Une conversation : le demandeur et la personne qui a trouvé l'objet ; MODERATOR et ADMIN lisent (loadConversation)
const loadTalk = [validateObjectId, d.loadConversation];
router.route('/:id/messages').get(loadTalk, d.read).post(loadTalk, d.write);
router.patch('/:id/messages/read', loadTalk, d.markRead);

module.exports = router;
