const jwt = require('jsonwebtoken');

const ROLES = ['USER', 'MODERATOR', 'ADMIN'];
const PUBLIC_METHODS = ['GET', 'HEAD', 'OPTIONS']; // lecture (OPTIONS : pré-requête CORS du navigateur)

function unauthorized(res, message) {
  res.set('WWW-Authenticate', 'Bearer');
  return res.status(401).json({ success: false, message });
}

/**
 * Authentification JWT (HS256), selon l'accès de la route (routes.js) :
 *  - 'public'  : aucun token (inscription, connexion) ;
 *  - 'read'    : lecture (GET) publique, écriture (POST, PUT, PATCH, DELETE) avec un token valide ;
 *                une lecture AVEC un token le fait vérifier, et l'utilisateur est transmis (ex. « mes annonces ») ;
 *  - 'private' : token valide obligatoire, même pour lire (utilisateurs, demandes, notifications).
 * Sans token valide : 401. Les en-têtes d'identité envoyés par le client sont toujours supprimés :
 * seule la gateway les écrit, à partir du token vérifié. Un client ne peut donc pas se faire passer pour un autre.
 * Lecture sans token : X-User-Role: ANONYMOUS (sans X-User-Id), pour que le service sache qu'il s'agit d'un
 * visiteur passé par la gateway, et non d'un appel direct au service (ex. un brouillon reste caché).
 */
const authenticate = (access = 'read') => (req, res, next) => {
  delete req.headers['x-user-id'];
  delete req.headers['x-user-role'];
  if (access === 'public' || req.method === 'OPTIONS') return next();
  // Lecture publique sans token : visiteur anonyme
  if (access === 'read' && PUBLIC_METHODS.includes(req.method) && !req.get('Authorization')) {
    req.headers['x-user-role'] = 'ANONYMOUS';
    return next();
  }

  const [scheme, token] = (req.get('Authorization') || '').split(' ');
  if (!/^Bearer$/i.test(scheme) || !token) {
    return unauthorized(res, 'Token manquant : en-tête « Authorization: Bearer <token> » obligatoire');
  }

  let payload;
  try {
    // algorithms imposé : un token signé autrement (ou « alg: none ») est refusé
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    return unauthorized(res, err.name === 'TokenExpiredError' ? 'Token expiré' : 'Token invalide');
  }
  // Contenu attendu : { sub, role, exp } — un token sans date d'expiration est refusé
  if (typeof payload.sub !== 'string' || !ROLES.includes(payload.role) || typeof payload.exp !== 'number') {
    return unauthorized(res, 'Token invalide (sub, role ou exp manquant)');
  }

  req.user = { id: payload.sub, role: payload.role };
  req.headers['x-user-id'] = payload.sub;
  req.headers['x-user-role'] = payload.role;
  next();
};

/** Réserve une route à certains rôles : 403 sinon (à placer après authenticate) */
function requireRole(...roles) {
  return (req, res, next) => {
    if (roles.includes(req.user.role)) return next();
    res.status(403).json({ success: false, message: `Action réservée aux rôles ${roles.join(', ')}` });
  };
}

module.exports = { ROLES, authenticate, requireRole };
