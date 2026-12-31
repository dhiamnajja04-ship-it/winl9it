const Match = require('../models/Match');
const { archivePostsOfMatches } = require('./postSync');
const { TRANSITIONS, canTransition } = require('./workflow');
const { isTaken } = require('./exclusivity');

/**
 * Règles d'un changement de statut, partagées par les routes HTTP (match.controller.js) et par les messages
 * RabbitMQ du Verification Service (messaging/verificationEvents.js) : les mêmes règles partout.
 */

/**
 * Règles métier d'un changement de statut.
 * Renvoie un message d'erreur (409) si le changement est interdit, sinon null.
 */
async function checkStatusChange(match, newStatus) {
  if (!canTransition(match.status, newStatus)) {
    const allowed = TRANSITIONS[match.status];
    return `Transition interdite : ${match.status} → ${newStatus}` +
      (allowed.length ? ` (autorisé : ${allowed.join(', ')})` : ` (${match.status} est un état final)`);
  }
  // Un objet ne peut appartenir qu'à une seule correspondance confirmée
  if (newStatus === 'CONFIRMÉ' && await isTaken(match.lostItemId, match.foundItemId, match._id)) {
    return 'Cet objet fait déjà partie d\'une autre correspondance confirmée';
  }
  return null;
}

/** Après confirmation : les autres propositions sur le même objet sont rejetées automatiquement */
async function rejectConcurrentMatches(match) {
  const concurrents = await Match.find({
    _id: { $ne: match._id },
    status: 'PROPOSÉ',
    $or: [{ lostItemId: match.lostItemId }, { foundItemId: match.foundItemId }],
  }).distinct('_id');
  if (!concurrents.length) return 0;
  const { modifiedCount } = await Match.updateMany(
    { _id: { $in: concurrents }, status: 'PROPOSÉ' },
    {
      $set: { status: 'REJETÉ' },
      $push: {
        history: {
          from: 'PROPOSÉ',
          to: 'REJETÉ',
          date: new Date(),
          comment: `Rejet automatique : objet confirmé dans la correspondance ${match._id}`,
        },
      },
    }
  );
  await archivePostsOfMatches(concurrents, 'Correspondance rejetée automatiquement');
  return modifiedCount;
}

module.exports = { checkStatusChange, rejectConcurrentMatches };
