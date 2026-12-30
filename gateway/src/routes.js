/**
 * Table des routes de la gateway : préfixe d'URL → nom du service dans Consul.
 * Aucune adresse ici : la gateway demande à Consul où se trouvent les instances saines.
 *
 * access (contrôlé par middlewares/auth.js) :
 *   'public'  → aucun token (inscription, connexion) ;
 *   'read'    → lecture (GET) publique, écriture avec token ;
 *   'private' → token obligatoire, même pour lire.
 *
 * Ajouter un service = ajouter une ligne (le service doit s'inscrire dans Consul sous ce nom).
 */
const ROUTES = [
  // User Service — Adem : s'inscrire et se connecter sans token ; utilisateurs et rôles : token même pour lire
  { prefix: '/api/auth', service: 'user-service', access: 'public' },
  { prefix: '/api/users', service: 'user-service', access: 'private' },
  { prefix: '/api/roles', service: 'user-service', access: 'private' },

  // Matching Service — Dhia
  { prefix: '/api/matches', service: 'matching-service', access: 'read' },
  { prefix: '/api/feedbacks', service: 'matching-service', access: 'read' },
  { prefix: '/api/posts', service: 'matching-service', access: 'read' },

  // Lost Item Service — Feres
  { prefix: '/api/lost-items', service: 'lost-item-service', access: 'read' },

  // Found Item Service — Aymen
  { prefix: '/api/found-items', service: 'found-item-service', access: 'read' },

  // Verification Service — Yassine : token même pour lire
  { prefix: '/api/verifications', service: 'verification-service', access: 'private' },

  // Notification Service (partagé) : chacun ne voit que ses notifications
  { prefix: '/api/notifications', service: 'notification-service', access: 'private' },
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
