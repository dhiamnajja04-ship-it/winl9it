// Gestion centralisée des erreurs (validation Mongoose, doublons, base injoignable, erreurs serveur)
module.exports = function errorHandler(err, req, res, next) {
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
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ success: false, message: 'Données invalides', errors });
  }
  if (err.code === 11000) {
    const isFeedback = err.keyPattern && 'userId' in err.keyPattern;
    return res.status(409).json({
      success: false,
      message: isFeedback
        ? 'Cet utilisateur a déjà donné son avis sur cette correspondance'
        : 'Cette correspondance (lostItemId + foundItemId) existe déjà',
    });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ success: false, message: `Valeur invalide pour ${err.path}` });
  }
  console.error(err);
  res.status(500).json({ success: false, message: 'Erreur interne du serveur' });
};
