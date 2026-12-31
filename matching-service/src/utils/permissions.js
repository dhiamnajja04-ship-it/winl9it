/**
 * Droits sur les avis et les publications quand le service est derrière l'API Gateway :
 * modifier, publier, archiver ou supprimer est réservé à l'auteur, à un modérateur ou à un administrateur.
 * L'utilisateur vient des en-têtes X-User-Id / X-User-Role, écrits par la gateway à partir du token vérifié.
 *
 * Sans ces en-têtes (service seul sur le port 3004), aucun contrôle : rien ne change.
 */
const PRIVILEGED = ['MODERATOR', 'ADMIN'];

/** true si l'utilisateur de la requête peut gérer une ressource dont l'auteur est ownerId */
function canManage(req, ownerId) {
  const userId = req.get('X-User-Id');
  if (!userId) return true;
  return userId === ownerId || PRIVILEGED.includes(req.get('X-User-Role'));
}

const forbidden = (res) =>
  res.status(403).json({ success: false, message: 'Action réservée à l\'auteur, à un modérateur ou à un administrateur' });

/**
 * Brouillons : une publication BROUILLON n'est lisible que par son auteur, un modérateur ou un administrateur.
 * Un visiteur passé par la gateway (sans token) arrive avec X-User-Role: ANONYMOUS et sans X-User-Id.
 * Sans aucun de ces en-têtes (service seul sur le port 3004), aucun contrôle.
 */
function canSeeDraft(req, authorId) {
  const userId = req.get('X-User-Id');
  const role = req.get('X-User-Role');
  if (!userId && !role) return true;
  return PRIVILEGED.includes(role) || (Boolean(userId) && userId === authorId);
}

/** Filtre MongoDB des brouillons visibles dans une liste (null : tous, sans restriction) */
function visibleDrafts(req) {
  const userId = req.get('X-User-Id');
  const role = req.get('X-User-Role');
  if ((!userId && !role) || PRIVILEGED.includes(role)) return null;
  const notDraft = { status: { $ne: 'BROUILLON' } };
  return userId ? { $or: [notDraft, { authorId: userId }] } : notDraft; // les autres, ou ses propres brouillons
}

/**
 * Middleware : route réservée aux modérateurs et administrateurs (403 sinon). La gateway le vérifie déjà ;
 * le service le revérifie, au cas où une requête passerait la gateway par un chemin inattendu.
 */
function requireModerator(req, res, next) {
  if (!req.get('X-User-Id') || PRIVILEGED.includes(req.get('X-User-Role'))) return next();
  res.status(403).json({ success: false, message: `Action réservée aux rôles ${PRIVILEGED.join(', ')}` });
}

module.exports = { canManage, forbidden, requireModerator, canSeeDraft, visibleDrafts };
