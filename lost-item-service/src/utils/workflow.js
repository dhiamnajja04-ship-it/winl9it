/**
 * Cycle de vie d'une annonce.
 *
 *   OUVERTE ──► ARCHIVÉE (retirée par l'auteur) ──► OUVERTE
 *      │
 *      └──► FERMÉE (objet restitué : état final)
 *
 * L'événement RabbitMQ verification.returned ferme l'annonce, même archivée (l'objet a été remis).
 */
const TRANSITIONS = {
  OUVERTE: ['ARCHIVÉE', 'FERMÉE'],
  ARCHIVÉE: ['OUVERTE'],
  FERMÉE: [],
};

const STATUSES = Object.keys(TRANSITIONS);

const canTransition = (from, to) => (TRANSITIONS[from] || []).includes(to);

module.exports = { TRANSITIONS, STATUSES, canTransition };
