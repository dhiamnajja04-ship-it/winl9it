const mongoose = require('mongoose');
const LostItem = require('../models/LostItem');
const InvalidMessage = require('./InvalidMessage');

/**
 * Événements RabbitMQ du Lost Item Service (format : docs/CONTRATS.md).
 *  - publiés : lost-item.created (annonce créée) et lost-item.deleted (annonce supprimée), via la boîte d'envoi ;
 *  - reçu   : verification.returned, quand l'objet a été remis à son propriétaire → annonce FERMÉE.
 */
const QUEUE = 'lost-item-service.events';
const ROUTING_KEYS = ['verification.returned'];

/** Contenu de lost-item.created, au format attendu par le Matching Service */
function createdEvent(item) {
  return {
    id: String(item._id),
    category: item.category,
    // Titre + description : le matching compare les mots des deux annonces (2000 caractères maximum)
    description: `${item.title}. ${item.description}`.slice(0, 2000),
    location: { lat: item.location.lat, lng: item.location.lng },
    date: item.date.toISOString(),
    userId: item.userId,
  };
}

/** verification.returned → l'annonce est fermée. Reçu deux fois : la 2e fois ne change rien. */
async function handleEvent(routingKey, content) {
  if (!ROUTING_KEYS.includes(routingKey)) throw new InvalidMessage(`clé de routage inconnue : ${routingKey}`);
  let data;
  try {
    data = JSON.parse(content.toString('utf8'));
  } catch (err) {
    throw new InvalidMessage('JSON invalide');
  }
  const { lostItemId, requestId } = data || {};
  if (typeof lostItemId !== 'string' || !mongoose.isValidObjectId(lostItemId)) {
    throw new InvalidMessage('lostItemId manquant ou invalide');
  }

  // Une seule opération : « fermer si elle n'est pas déjà fermée » (pas de double effet)
  const { modifiedCount } = await LostItem.updateOne(
    { _id: lostItemId, status: { $ne: 'FERMÉE' } },
    { $set: { status: 'FERMÉE', closedAt: new Date(), closedReason: `Objet restitué (demande ${requestId || 'inconnue'})` } }
  );
  if (modifiedCount) return `annonce ${lostItemId} fermée (objet restitué)`;
  return (await LostItem.exists({ _id: lostItemId }))
    ? `annonce ${lostItemId} déjà fermée : rien à faire`
    : `annonce ${lostItemId} introuvable : ignoré`;
}

module.exports = { QUEUE, ROUTING_KEYS, createdEvent, handleEvent };
