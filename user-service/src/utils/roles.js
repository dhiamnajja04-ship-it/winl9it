const Role = require('../models/Role');

// Rôles système : recréés à chaque démarrage s'ils manquent, jamais supprimés ni renommés
const SYSTEM_ROLES = [
  { name: 'USER', level: 'USER', description: 'Utilisateur : publie des annonces, demande une restitution' },
  { name: 'MODERATOR', level: 'MODERATOR', description: 'Modérateur : valide les correspondances et les demandes' },
  { name: 'ADMIN', level: 'ADMIN', description: 'Administrateur : gère les utilisateurs et les rôles' },
];

async function ensureSystemRoles() {
  for (const { name, level, description } of SYSTEM_ROLES) {
    // upsert : créé s'il n'existe pas ; la description modifiée par un ADMIN est gardée
    await Role.updateOne(
      { name },
      { $set: { level, system: true }, $setOnInsert: { description } },
      { upsert: true }
    );
  }
}

/** Niveau de droits d'un rôle (ce qui va dans le token) : USER si le rôle est inconnu */
async function levelOf(roleName) {
  const role = await Role.findOne({ name: roleName });
  return role ? role.level : 'USER';
}

module.exports = { SYSTEM_ROLES, ensureSystemRoles, levelOf };
