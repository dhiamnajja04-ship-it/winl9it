/**
 * Cycle de vie d'une demande de restitution.
 *
 *   EN_ATTENTE ──► APPROUVÉE ──► RESTITUÉE (objet remis)
 *        │
 *        └──► REFUSÉE (avec la raison)
 *
 * REFUSÉE et RESTITUÉE sont des états finaux. Seuls un MODERATOR ou un ADMIN décident.
 */
const TRANSITIONS = {
  EN_ATTENTE: ['APPROUVÉE', 'REFUSÉE'],
  APPROUVÉE: ['RESTITUÉE'],
  REFUSÉE: [],
  RESTITUÉE: [],
};

const STATUSES = Object.keys(TRANSITIONS);

// Une demande « active » bloque une 2e demande sur la même correspondance
const ACTIVE = ['EN_ATTENTE', 'APPROUVÉE'];

const canTransition = (from, to) => (TRANSITIONS[from] || []).includes(to);

module.exports = { TRANSITIONS, STATUSES, ACTIVE, canTransition };
