const express = require('express');
const validateObjectId = require('../middlewares/validateObjectId');
const { requireUser } = require('../middlewares/identity');
const { upload } = require('../middlewares/upload');
const c = require('../controllers/foundItem.controller');
const m = require('../controllers/media.controller');

const router = express.Router();

// Lecture publique ; « mine » avant /:id, sinon « mine » serait pris pour un id
router.get('/', c.list);
router.get('/mine', requireUser, c.mine);
router.get('/:id', validateObjectId, c.getOne);
router.get('/:id/media/:mediaId', validateObjectId, m.getMediaFile);

// Écriture : utilisateur connecté ; modifier, supprimer, ajouter une photo : auteur, MODERATOR, ADMIN
const own = [requireUser, validateObjectId, c.loadOwnItem];
router.post('/', requireUser, c.create);
router.put('/:id', own, c.update);
router.patch('/:id/status', own, c.changeStatus);
router.delete('/:id', own, c.remove);
router.post('/:id/media', own, upload, m.addMedia); // droits vérifiés AVANT de recevoir le fichier
router.delete('/:id/media/:mediaId', own, m.deleteMedia);

module.exports = router;
