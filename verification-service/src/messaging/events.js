/**
 * Événements RabbitMQ publiés par le Verification Service (format : docs/CONTRATS.md), via la boîte d'envoi :
 *   verification.approved → Matching (correspondance CONFIRMÉ) et Notification (« demande approuvée » au demandeur,
 *                           « rendez-vous » à la personne qui a trouvé l'objet) ;
 *   verification.rejected → Notification (« demande refusée », avec la raison) ;
 *   verification.returned → Matching (RESTITUÉ), Lost Item et Found Item (annonces FERMÉE).
 * Ce service ne reçoit aucun message.
 */
const ROUTING_KEYS = {
  APPROUVÉE: 'verification.approved',
  REFUSÉE: 'verification.rejected',
  RESTITUÉE: 'verification.returned',
};

/** Contenu du message pour une demande qui vient de changer de statut */
function statusEvent(request) {
  const payload = {
    requestId: String(request._id),
    matchId: request.matchId,
    lostItemId: request.lostItemId,
    foundItemId: request.foundItemId,
    requesterId: request.requesterId,
  };
  if (request.status === 'REFUSÉE') payload.reason = request.decisionComment;
  if (request.status === 'APPROUVÉE') {
    payload.finderId = request.finderId || null;
    payload.returnPlace = request.returnPlace || null;
    payload.returnAt = request.returnAt || null;
  }
  return payload;
}

module.exports = { ROUTING_KEYS, statusEvent };
