const jwt = require('jsonwebtoken');

/**
 * Token JWT signé en HS256 avec JWT_SECRET (le même que la gateway, qui le vérifie).
 * Contenu fixé dans docs/CONTRATS.md : { sub, role, exp } — sub = _id de l'utilisateur,
 * role = niveau de son rôle (USER, MODERATOR ou ADMIN), exp = date d'expiration (2 h).
 */
const VALIDITY_S = 2 * 3600;

function signToken(userId, level) {
  const exp = Math.floor(Date.now() / 1000) + VALIDITY_S;
  return jwt.sign({ sub: String(userId), role: level, exp }, process.env.JWT_SECRET, {
    algorithm: 'HS256',
    noTimestamp: true, // pas de champ iat : le contenu est exactement { sub, role, exp }
  });
}

module.exports = { signToken, VALIDITY_S };
