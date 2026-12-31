const mongoose = require('mongoose');
const { getJson, ServiceUnavailable } = require('./services');

// Date complète avec son fuseau (…Z ou …+01:00) : sans fuseau, le serveur (heure UTC) se tromperait d'une heure
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const isEmpty = (v) => v === undefined || v === null || v === '';

/** Lit { returnPlace, returnAt } : renvoie les deux valeurs, {} s'ils sont absents, ou { error } */
function readMeeting({ returnPlace, returnAt }) {
  if (isEmpty(returnPlace) && isEmpty(returnAt)) return {}; // facultatif pour l'API
  if (isEmpty(returnPlace) || isEmpty(returnAt)) return { error: 'Rendez-vous : donnez le lieu ET la date' };

  const place = typeof returnPlace === 'string' ? returnPlace.trim() : '';
  if (place.length < 3 || place.length > 100) return { error: 'Lieu du rendez-vous : 3 à 100 caractères' };

  const at = typeof returnAt === 'string' && ISO_DATE.test(returnAt) ? new Date(returnAt) : null;
  if (!at || Number.isNaN(at.getTime())) return { error: 'Date du rendez-vous invalide (format ISO avec fuseau attendu)' };
  if (at <= new Date()) return { error: 'La date du rendez-vous doit être dans le futur' };
  return { returnPlace: place, returnAt: at };
}

/**
 * Qui a trouvé l'objet ? On le demande au Found Item Service.
 * null si l'annonce n'existe plus, si le service est éteint, ou si c'est le demandeur lui-même :
 * la demande continue sans rendez-vous ni discussion, elle n'est jamais bloquée.
 */
async function fetchFinderId(foundItemId, requesterId) {
  if (!mongoose.isValidObjectId(foundItemId)) return null;
  try {
    const { status, body } = await getJson('found-item-service', `/api/found-items/${foundItemId}`);
    const finderId = status === 200 && body.data ? body.data.userId : null;
    return finderId && finderId !== requesterId ? finderId : null;
  } catch (err) {
    if (err instanceof ServiceUnavailable) return null;
    throw err;
  }
}

module.exports = { readMeeting, fetchFinderId };
