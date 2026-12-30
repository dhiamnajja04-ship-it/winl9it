const mongoose = require('mongoose');
const FoundItem = require('../models/FoundItem');
const InvalidMessage = require('./InvalidMessage');

/**
 * Événements RabbitMQ du Found Item Service (format : docs/CONTRATS.md).
 *  - publiés : found-item.created (annonce créée) et found-item.deleted (annonce supprimée), via la boîte d'envoi ;
 *  - reçu   : verification.returned, quand l'objet a été remis à son propriétaire → annonce FERMÉE.
 */
const QUEUE = 'found-item-service.events';
const ROUTING_KEYS = ['verification.returned'];

/** Contenu de found-item.created, au format attendu par le Matching Service */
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
  const { foundItemId, requestId } = data || {};
  if (typeof foundItemId !== 'string' || !mongoose.isValidObjectId(foundItemId)) {
    throw new InvalidMessage('foundItemId manquant ou invalide');
  }

  // Une seule opération : « fermer si elle n'est pas déjà fermée » (pas de double effet)
  const { modifiedCount } = await FoundItem.updateOne(
    { _id: foundItemId, status: { $ne: 'FERMÉE' } },
    { $set: { status: 'FERMÉE', closedAt: new Date(), closedReason: `Objet restitué (demande ${requestId || 'inconnue'})` } }
  );
  if (modifiedCount) return `annonce ${foundItemId} fermée (objet restitué)`;
  return (await FoundItem.exists({ _id: foundItemId }))
    ? `annonce ${foundItemId} déjà fermée : rien à faire`
    : `annonce ${foundItemId} introuvable : ignoré`;
}

module.exports = { QUEUE, ROUTING_KEYS, createdEvent, handleEvent };
