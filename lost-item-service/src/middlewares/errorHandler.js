const multer = require('multer');

// Gestion centralisée des erreurs (photo refusée, validation Mongoose, base injoignable, erreurs serveur)
module.exports = function errorHandler(err, req, res, next) {
  // Photo refusée par multer : trop grosse (413), mauvais champ ou plusieurs fichiers (400)
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ success: false, message: 'Photo trop grosse : 2 Mo maximum' });
    }
    return res.status(400).json({ success: false, message: 'Une seule photo, dans le champ « photo » (multipart/form-data)' });
  }
  // Corps de requête refusé par express.json() : JSON mal formé (400), trop gros (413)…
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'JSON invalide' });
  }
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ success: false, message: err.expose ? err.message : 'Requête invalide' });
  }
  // MongoDB coupé : 503 (service indisponible) et non 500, comme /health
  if (err.name === 'MongoServerSelectionError' || err.name === 'MongoNetworkError') {
    console.warn(`⚠️  MongoDB injoignable (${req.method} ${req.originalUrl}) : ${err.message}`);
    return res.status(503).json({ success: false, message: 'Base de données injoignable, réessayez plus tard' });
  }
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => (e.name === 'CastError' ? `Valeur invalide pour ${e.path}` : e.message));
    return res.status(400).json({ success: false, message: 'Données invalides', errors });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Valeur invalide pour ${err.path}` });
  }
  console.error(err);
  res.status(500).json({ success: false, message: 'Erreur interne du serveur' });
};
