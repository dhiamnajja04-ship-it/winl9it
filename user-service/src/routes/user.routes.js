const express = require('express');
const validateObjectId = require('../middlewares/validateObjectId');
const { requireUser, requireRole } = require('../middlewares/identity');
const c = require('../controllers/user.controller');

const router = express.Router();

router.use(requireUser); // toutes les routes : utilisateur connecté

// Mon profil — avant /:id, sinon « me » serait pris pour un id
router.route('/me').get(c.getMe).put(c.updateMe);

// Tout le reste : administrateurs seulement
router.use(requireRole('ADMIN'));
router.route('/').get(c.getUsers).post(c.createUser);
router.route('/:id').all(validateObjectId).get(c.getUser).put(c.updateUser).delete(c.deleteUser);

module.exports = router;
