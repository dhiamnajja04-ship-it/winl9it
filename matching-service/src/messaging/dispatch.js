const { handleItemMessage, handleItemDeleted } = require('./itemEvents');
const InvalidMessage = require('./InvalidMessage');
const { handleVerificationApproved, handleVerificationReturned } = require('./verificationEvents');

/**
 * Aiguillage des messages RabbitMQ reçus par le Matching Service : clé de routage → traitement.
 * La file « matching-service.items » est liée à toutes ces clés (config/rabbitmq.js).
 */
const HANDLERS = {
  'lost-item.created': handleItemMessage,
  'found-item.created': handleItemMessage,
  'lost-item.deleted': handleItemDeleted,
  'found-item.deleted': handleItemDeleted,
  'verification.approved': handleVerificationApproved,
  'verification.returned': handleVerificationReturned,
};

const ROUTING_KEYS = Object.keys(HANDLERS);

/** Traite un message ; renvoie un résumé pour le journal */
async function handleMessage(routingKey, content) {
  const handler = HANDLERS[routingKey];
  if (!handler) throw new InvalidMessage(`clé de routage inconnue : ${routingKey}`);
  return handler(routingKey, content);
}

module.exports = { handleMessage, ROUTING_KEYS };
