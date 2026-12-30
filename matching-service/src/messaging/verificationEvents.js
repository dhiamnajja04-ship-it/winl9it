const mongoose = require('mongoose');
const Match = require('../models/Match');
const { InvalidMessage } = require('./itemEvents');
const { checkStatusChange, rejectConcurrentMatches } = require('../utils/matchStatus');

/**
 * Messages du Verification Service (format : docs/CONTRATS.md) :
 *   verification.approved → la correspondance passe à CONFIRMÉ (les propositions concurrentes sont rejetées) ;
 *   verification.returned → l'objet a été remis : la correspondance passe à RESTITUÉ.
 * Mêmes règles que les routes HTTP (utils/matchStatus.js). Reçu deux fois : la 2e fois, il n'y a rien à faire.
 */

/** Contenu du message : { requestId, matchId, … } ; matchId doit être un id MongoDB */
function parse(content) {
  let data;
  try {
    data = JSON.parse(content.toString('utf8'));
  } catch (err) {
    throw new InvalidMessage('JSON invalide');
  }
  if (!data || typeof data.matchId !== 'string' || !mongoose.isValidObjectId(data.matchId)) {
    throw new InvalidMessage('matchId manquant ou invalide');
  }
  return data;
}

/** PROPOSÉ → CONFIRMÉ ; renvoie un message d'explication si c'est impossible, sinon null */
async function confirm(match, comment) {
  const error = await checkStatusChange(match, 'CONFIRMÉ');
  if (error) return error;
  match.setStatus('CONFIRMÉ', comment);
  await match.save();
  await rejectConcurrentMatches(match);
  return null;
}

async function handleVerificationApproved(routingKey, content) {
  const { matchId, requestId } = parse(content);
  const match = await Match.findById(matchId);
  if (!match) return `correspondance ${matchId} introuvable : ignoré`;
  if (match.status !== 'PROPOSÉ') return `correspondance ${matchId} déjà ${match.status} : rien à faire`;

  const error = await confirm(match, `Demande de restitution ${requestId} approuvée`);
  return error ? `correspondance ${matchId} : confirmation impossible (${error})` : `correspondance ${matchId} → CONFIRMÉ`;
}

async function handleVerificationReturned(routingKey, content) {
  const { matchId, requestId } = parse(content);
  const match = await Match.findById(matchId);
  if (!match) return `correspondance ${matchId} introuvable : ignoré`;
  if (match.status === 'RESTITUÉ') return `correspondance ${matchId} déjà RESTITUÉ : rien à faire`;

  // Message « approuvée » pas encore traité (autre instance) : on confirme d'abord, la règle reste la même
  if (match.status === 'PROPOSÉ') {
    const error = await confirm(match, `Demande de restitution ${requestId} approuvée`);
    if (error) return `correspondance ${matchId} : restitution impossible (${error})`;
  }
  const error = await checkStatusChange(match, 'RESTITUÉ');
  if (error) return `correspondance ${matchId} : restitution impossible (${error})`;
  match.setStatus('RESTITUÉ', `Objet remis à son propriétaire (demande ${requestId})`);
  await match.save();
  return `correspondance ${matchId} → RESTITUÉ`;
}

module.exports = { handleVerificationApproved, handleVerificationReturned };
