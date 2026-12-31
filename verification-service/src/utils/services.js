const { discover } = require('../config/consul');

/**
 * Appels HTTP vers les autres services (lecture seulement) : l'adresse vient de Consul, jamais écrite en dur.
 * Le Verification Service ne lit pas leurs bases : il leur DEMANDE la correspondance ou l'annonce.
 *
 *   matching-service  : GET /api/matches/:id    → statut, lostItemId, foundItemId
 *   lost-item-service : GET /api/lost-items/:id → auteur de l'annonce d'objet perdu
 *   found-item-service : GET /api/found-items/:id → auteur de l'annonce retrouvée (sans le détail secret)
 */
const TIMEOUT_MS = 3000;

/** Un service nécessaire ne répond pas → la requête reçoit un 503 (errorHandler.js) */
class ServiceUnavailable extends Error {}

/** GET <service><path> ; renvoie { status, body } */
async function getJson(service, path) {
  let base;
  try {
    base = await discover(service);
  } catch (err) {
    throw new ServiceUnavailable(`Consul injoignable (${err.message})`);
  }
  if (!base) throw new ServiceUnavailable(`Aucune instance saine de ${service}`);
  try {
    const response = await fetch(base + path, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: response.status, body: await response.json() };
  } catch (err) {
    throw new ServiceUnavailable(`${service} ne répond pas (${err.message})`);
  }
}

module.exports = { getJson, ServiceUnavailable };
