const multer = require('multer');

/**
 * Réception d'une photo (multipart/form-data, champ « photo ») avec multer.
 * En mémoire : le fichier est d'abord vérifié (type réel, voir media.controller.js), puis enregistré dans MongoDB.
 * Au-delà de 2 Mo, multer arrête la lecture → 413 (errorHandler.js).
 */
const MAX_BYTES = 2 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
}).single('photo');

module.exports = { upload };
