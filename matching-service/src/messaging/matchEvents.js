const Item = require('../models/Item');
const outbox = require('./outbox');

/**
 * match.created (pour le Notification Service) : « une correspondance a été trouvée ».
 * Les auteurs des deux annonces sont lus dans les copies reçues par RabbitMQ (Item) ; si aucun n'est connu
 * (correspondance saisie à la main avec des ids inconnus), il n'y a personne à prévenir : rien n'est publié.
 * Passe par la boîte d'envoi : le message part plus tard si RabbitMQ est éteint.
 */
async function publishMatchCreated(match) {
  const [lost, found] = await Promise.all([
    Item.findOne({ type: 'LOST', itemId: match.lostItemId }),
    Item.findOne({ type: 'FOUND', itemId: match.foundItemId }),
  ]);
  if (!lost && !found) return false;
  await outbox.add('match.created', {
    matchId: String(match._id),
    lostItemId: match.lostItemId,
    foundItemId: match.foundItemId,
    category: match.category,
    score: match.score,
    lostUserId: lost ? lost.userId : null,
    foundUserId: found ? found.userId : null,
  });
  return true;
}

module.exports = { publishMatchCreated };
