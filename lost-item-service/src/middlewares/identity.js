/**
 * Utilisateur de la requête, transmis par l'API Gateway : X-User-Id et X-User-Role sont écrits par la gateway
 * à partir du token vérifié (ceux envoyés par le client sont supprimés). Le service ne lit jamais
 * l'utilisateur dans le corps de la requête.
 *
 * En Docker, le port du service n'est pas ouvert : on ne peut l'appeler que par la gateway.
 */
const PRIVILEGED = ['MODERATOR', 'ADMIN'];

/** Utilisateur de la requête, ou null (lecture anonyme) */
function currentUser(req) {
  const id = req.get('X-User-Id');
  return id ? { id, role: req.get('X-User-Role') || 'USER' } : null;
}

/** Route réservée aux utilisateurs connectés : 401 sinon */
function requireUser(req, res, next) {
  req.user = currentUser(req);
  if (!req.user) {
    return res.status(401).json({ success: false, message: 'Connexion requise (token envoyé à la gateway)' });
  }
  next();
}

/** L'utilisateur peut-il gérer une ressource dont l'auteur est ownerId ? (auteur, MODERATOR, ADMIN) */
const canManage = (user, ownerId) => Boolean(user) && (user.id === ownerId || PRIVILEGED.includes(user.role));

module.exports = { currentUser, requireUser, canManage };
