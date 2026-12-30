const Match = require('../models/Match');

/**
 * Règle métier d'exclusivité : un objet (perdu ou retrouvé) qui fait déjà partie d'une correspondance
 * CONFIRMÉ ou RESTITUÉ ne peut plus recevoir d'autre proposition, ni être confirmé ailleurs.
 * Utilisée partout où une correspondance est créée, modifiée ou confirmée (API et RabbitMQ).
 *
 * exceptId : la correspondance elle-même (on ne la compte pas quand on la modifie ou la confirme)
 */
async function isTaken(lostItemId, foundItemId, exceptId = null) {
  const filter = {
    status: { $in: ['CONFIRMÉ', 'RESTITUÉ'] },
    $or: [{ lostItemId: String(lostItemId) }, { foundItemId: String(foundItemId) }],
  };
  if (exceptId) filter._id = { $ne: exceptId };
  return Boolean(await Match.exists(filter));
}

const TAKEN_MESSAGE = 'Cet objet fait déjà partie d\'une correspondance confirmée ou restituée';

module.exports = { isTaken, TAKEN_MESSAGE };
