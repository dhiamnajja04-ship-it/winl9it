const express = require('express');
const validateObjectId = require('../middlewares/validateObjectId');
const { requireUser } = require('../middlewares/identity');
const c = require('../controllers/verification.controller');

const router = express.Router();

router.use(requireUser); // toutes les routes : utilisateur connecté (la gateway exige aussi un token pour lire)

router.route('/').get(c.list).post(c.create);

// Une demande précise : le demandeur, un MODERATOR ou un ADMIN (loadRequest)
const load = [validateObjectId, c.loadRequest];
router.route('/:id').get(load, c.getOne).put(load, c.update).delete(load, c.remove);
router.patch('/:id/status', load, c.changeStatus); // décision : MODERATOR, ADMIN
router.get('/:id/history', load, c.history);

module.exports = router;
