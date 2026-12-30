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
 * Documentation Swagger de chaque service, à travers la gateway (GET public) :
 * /docs/<nom>/ → /api-docs/ du service. L'interface (dossier public/) est servie par la gateway elle-même.
 */
const DOCS = [
  { name: 'users', service: 'user-service' },
  { name: 'lost-items', service: 'lost-item-service' },
  { name: 'found-items', service: 'found-item-service' },
  { name: 'matches', service: 'matching-service' },
  { name: 'verifications', service: 'verification-service' },
  { name: 'notifications', service: 'notification-service' },
];

module.exports = { ROUTES, DOCS };
