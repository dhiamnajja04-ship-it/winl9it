/**
 * Table des routes de la gateway : préfixe d'URL → nom du service dans Consul.
 * Aucune adresse ici : la gateway demande à Consul où se trouvent les instances saines.
 *
 * Ajouter un service = ajouter une ligne (le service doit s'inscrire dans Consul sous ce nom).
 */
const ROUTES = [
  // Matching Service — Dhia
  { prefix: '/api/matches', service: 'matching-service' },
  { prefix: '/api/feedbacks', service: 'matching-service' },
  { prefix: '/api/posts', service: 'matching-service' },

  // À décommenter quand chaque service sera prêt (préfixes et noms à confirmer avec chaque membre)
  // { prefix: '/api/users', service: 'user-service' },                 // Adem — port 3001
  // { prefix: '/api/lost-items', service: 'lost-item-service' },       // Feres — port 3002
  // { prefix: '/api/found-items', service: 'found-item-service' },     // Aymen — port 3003
  // { prefix: '/api/verifications', service: 'verification-service' }, // Yassine — port 3005
];

/**
 * Interface web du Matching Service, servie via la gateway (http://localhost:3000) :
 * uniquement ces fichiers statiques, en GET. Elle appelle ensuite les routes /api/... ci-dessus.
 */
const UI = {
  service: 'matching-service',
  paths: ['/', '/index.html', '/logo.svg', '/logo-full.svg', '/services.json', '/api-docs', '/api-docs/*'],
};

module.exports = { ROUTES, UI };
