const Notification = require('../models/Notification');
const InvalidMessage = require('./InvalidMessage');

/**
 * Événements reçus par le Notification Service (format : docs/CONTRATS.md) → notifications :
 *   match.created          → « Correspondance trouvée » à l'auteur de l'objet perdu ET à celui de l'objet retrouvé ;
 *   verification.approved  → « Demande approuvée » au demandeur ; si un rendez-vous est fixé, son lieu et sa date sont
 *                            dans le texte, et la personne qui a trouvé l'objet reçoit « Remise de l'objet » ;
 *   verification.rejected  → « Demande refusée » au demandeur, avec la raison.
 */
const QUEUE = 'notification-service.events';
const ROUTING_KEYS = ['match.created', 'verification.approved', 'verification.rejected'];

const isText = (v) => typeof v === 'string' && v.trim() !== '';

function parse(content) {
  try {
    return JSON.parse(content.toString('utf8'));
  } catch (err) {
    throw new InvalidMessage('JSON invalide');
  }
}

/**
 * Crée la notification si elle n'existe pas déjà : « insérer seulement si (userId, key) est absent » (upsert).
 * Renvoie 1 si elle vient d'être créée, 0 si elle existait (message reçu deux fois).
 */
async function notify(userId, key, fields) {
  try {
    const { upsertedCount } = await Notification.updateOne(
      { userId, key },
      { $setOnInsert: { userId, key, ...fields } },
      { upsert: true, runValidators: true }
    );
    return upsertedCount;
  } catch (err) {
    if (err.code === 11000) return 0; // deux instances au même instant : l'index unique a gardé la première
    throw err;
  }
}

async function onMatchCreated(data) {
  const { matchId, lostItemId, foundItemId, category, score, lostUserId, foundUserId } = data;
  if (!isText(matchId)) throw new InvalidMessage('matchId manquant');
  const key = `match.created:${matchId}`;
  const link = { matchId, lostItemId, foundItemId };
  let created = 0;
  if (isText(lostUserId)) {
    created += await notify(lostUserId, key, {
      type: 'CORRESPONDANCE', title: 'Correspondance trouvée', link,
      message: `Un objet retrouvé ressemble à votre objet perdu (${category}, score ${score} %). Vous pouvez demander sa restitution.`,
    });
  }
  if (isText(foundUserId) && foundUserId !== lostUserId) {
    created += await notify(foundUserId, key, {
      type: 'CORRESPONDANCE', title: 'Correspondance trouvée', link,
      message: `L'objet que vous avez trouvé ressemble à un objet perdu (${category}, score ${score} %). Son propriétaire va peut-être demander sa restitution.`,
    });
  }
  return created;
}

/** « Rendez-vous : lieu, date. » à l'heure de Tunis (le conteneur est en UTC) ; '' si le message n'en contient pas */
function meetingText({ returnPlace, returnAt }) {
  const at = new Date(returnAt || NaN);
  if (!isText(returnPlace) || Number.isNaN(at.getTime())) return '';
  const when = at.toLocaleString('fr-FR', { timeZone: 'Africa/Tunis', dateStyle: 'full', timeStyle: 'short' });
  return ` Rendez-vous : ${returnPlace}, ${when}.`;
}

async function onVerification(routingKey, data) {
  const { requestId, requesterId, finderId, matchId, lostItemId, foundItemId, reason } = data;
  if (!isText(requestId) || !isText(requesterId)) throw new InvalidMessage('requestId et requesterId sont obligatoires');
  const approved = routingKey === 'verification.approved';
  const link = { matchId, requestId, lostItemId, foundItemId };
  const meeting = meetingText(data);
  let created = await notify(requesterId, `${routingKey}:${requestId}`, {
    type: approved ? 'DEMANDE_APPROUVÉE' : 'DEMANDE_REFUSÉE',
    title: approved ? 'Demande approuvée' : 'Demande refusée',
    message: approved
      ? `Votre demande de restitution a été approuvée : l'objet va vous être remis.${meeting}`
      : `Votre demande de restitution a été refusée. Raison : ${isText(reason) ? reason : 'non précisée'}`,
    link,
  });
  // La personne qui a trouvé l'objet : prévenue quand un rendez-vous est fixé
  if (approved && meeting && isText(finderId) && finderId !== requesterId) {
    created += await notify(finderId, `${routingKey}:${requestId}`, {
      type: 'RENDEZ_VOUS', title: 'Remise de l\'objet', link,
      message: `Le propriétaire de l'objet que vous avez trouvé a été vérifié.${meeting} Vous pouvez lui écrire dans Messages.`,
    });
  }
  return created;
}

/** Traite un message ; renvoie un résumé pour le journal */
async function handleEvent(routingKey, content) {
  if (!ROUTING_KEYS.includes(routingKey)) throw new InvalidMessage(`clé de routage inconnue : ${routingKey}`);
  const data = parse(content);
  if (!data || typeof data !== 'object') throw new InvalidMessage('contenu vide');
  const created = routingKey === 'match.created' ? await onMatchCreated(data) : await onVerification(routingKey, data);
  return created ? `${created} notification(s) créée(s)` : 'notification(s) déjà créée(s) ou aucun destinataire : rien à faire';
}

module.exports = { QUEUE, ROUTING_KEYS, handleEvent };
