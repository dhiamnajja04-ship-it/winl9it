const express = require('express');
const validateObjectId = require('../middlewares/validateObjectId');
const { requireUser, requireRole } = require('../middlewares/identity');
const c = require('../controllers/role.controller');

const router = express.Router();
const admin = requireRole('ADMIN');

router.use(requireUser); // lire : utilisateur connecté ; modifier : ADMIN

router.route('/').get(c.getRoles).post(admin, c.createRole);
router
  .route('/:id')
  .all(validateObjectId)
  .get(c.getRole)
  .put(admin, c.updateRole)
  .delete(admin, c.deleteRole);

module.exports = router;
