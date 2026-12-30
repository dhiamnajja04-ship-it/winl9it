const router = require('express').Router();
const ctrl = require('../controllers/match.controller');
const validateObjectId = require('../middlewares/validateObjectId');
const { requireModerator } = require('../utils/permissions');

router.route('/')
  .post(ctrl.createMatch)       // Ajouter
  .get(ctrl.getAllMatches);     // Lister

// Métier (déclarées avant /:id)
router.get('/stats', ctrl.getStats);                              // Tableau de bord
router.get('/suggestions/:lostItemId', ctrl.getSuggestions);      // Meilleures propositions
router.post('/auto', ctrl.autoMatch);                             // Matching automatique
router.patch('/:id/status', validateObjectId, requireModerator, ctrl.changeStatus); // Cycle de vie (MODERATOR, ADMIN)
router.get('/:id/history', validateObjectId, ctrl.getHistory);    // Historique des statuts

router.route('/:id')
  .all(validateObjectId)
  .get(ctrl.getMatchById)                     // Rechercher par id
  .put(requireModerator, ctrl.updateMatch)    // Modifier (MODERATOR, ADMIN)
  .delete(requireModerator, ctrl.deleteMatch); // Supprimer (MODERATOR, ADMIN)

module.exports = router;
