/**
 * Identité transmise par l'API Gateway : quand l'en-tête X-User-Id est présent
 * (la gateway l'écrit à partir du token vérifié, et supprime celui du client),
 * il remplace les userId / authorId envoyés par le client : avis, publications,
 * j'aime, commentaires. Personne ne peut donc agir au nom d'un autre.
 *
 * Sans cet en-tête (service appelé seul sur le port 3004), rien ne change.
 */
const FIELDS = ['userId', 'authorId'];

module.exports = function gatewayIdentity(req, res, next) {
  const userId = req.get('X-User-Id');
  if (userId) {
    for (const field of FIELDS) {
      // On remplace seulement un champ envoyé : un champ absent reste absent (règles 400 inchangées)
      if (req.body && typeof req.body === 'object' && field in req.body) req.body[field] = userId;
      // ex. DELETE …/comments/:id?authorId= ; pas en GET : ?userId= y est un filtre de recherche, pas une identité
      if (req.method !== 'GET' && field in req.query) req.query[field] = userId;
    }
  }
  next();
};
