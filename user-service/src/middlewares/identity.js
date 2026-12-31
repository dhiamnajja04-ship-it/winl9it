/**
 * Utilisateur de la requête, transmis par l'API Gateway : X-User-Id et X-User-Role sont écrits par la gateway
 * à partir du token vérifié (ceux envoyés par le client sont supprimés). Le service ne lit jamais
 * l'utilisateur dans le corps de la requête.
 *
 * En Docker, le port du service n'est pas ouvert : on ne peut l'appeler que par la gateway.
 */
function requireUser(req, res, next) {
  const id = req.get('X-User-Id');
  if (!id) {
    return res.status(401).json({ success: false, message: 'Connexion requise (token envoyé à la gateway)' });
  }
  req.user = { id, role: req.get('X-User-Role') || 'USER' };
  next();
}

/** Réserve une route à certains rôles : 403 sinon (à placer après requireUser) */
function requireRole(...roles) {
  return (req, res, next) => {
    if (roles.includes(req.user.role)) return next();
    res.status(403).json({ success: false, message: `Action réservée aux rôles ${roles.join(', ')}` });
  };
}

module.exports = { requireUser, requireRole };
