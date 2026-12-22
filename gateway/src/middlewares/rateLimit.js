const { rateLimit } = require('express-rate-limit');

/**
 * Limite de requêtes par IP : au-delà de RATE_LIMIT_MAX requêtes par fenêtre
 * de RATE_LIMIT_WINDOW_S secondes, la gateway répond 429 (Too Many Requests).
 * L'IP est celle de la connexion (« trust proxy » n'est pas activé) : un client ne peut pas
 * changer d'IP en envoyant un faux en-tête X-Forwarded-For.
 * Les compteurs sont en mémoire : chaque instance de la gateway a les siens.
 */
const windowS = Number(process.env.RATE_LIMIT_WINDOW_S || 60);
const max = Number(process.env.RATE_LIMIT_MAX || 500);

module.exports = rateLimit({
  windowMs: windowS * 1000,
  limit: max,
  standardHeaders: 'draft-7', // en-tête RateLimit (limite, restant, remise à zéro) + Retry-After
  legacyHeaders: false,
  message: { success: false, message: `Trop de requêtes : ${max} par ${windowS} s au maximum, réessayez plus tard` },
});
