const OutboxMessage = require('../models/OutboxMessage');
const rabbitmq = require('../config/rabbitmq');

/**
 * Boîte d'envoi : add() enregistre le message dans MongoDB puis essaie de l'envoyer tout de suite.
 * Les messages pas encore partis (RabbitMQ éteint) sont renvoyés toutes les 5 s, dans l'ordre.
 * Une correspondance est donc toujours créée, même sans RabbitMQ : son message partira plus tard.
 */
const RETRY_MS = 5000;
let timer = null;
let flushing = false;
let again = false; // un message est arrivé pendant un envoi : on recommence juste après

/** Enregistre un message à envoyer ; la réponse HTTP n'attend pas RabbitMQ */
async function add(routingKey, payload) {
  const message = await OutboxMessage.create({ routingKey, payload });
  flush();
  return message;
}

/** Envoie les messages en attente ; s'arrête à la première erreur (RabbitMQ coupé) */
async function flush() {
  if (flushing) {
    again = true;
    return;
  }
  if (!rabbitmq.isConnected()) return;
  flushing = true;
  try {
    const pending = await OutboxMessage.find({ sentAt: null }).sort({ createdAt: 1 }).limit(100);
    for (const message of pending) {
      try {
        await rabbitmq.publish(message.routingKey, message.payload);
        message.sentAt = new Date();
      } catch (err) {
        message.lastError = err.message;
        throw err;
      } finally {
        message.attempts += 1;
        await message.save();
      }
    }
    if (pending.length) console.log(`📤 ${pending.length} message(s) envoyé(s) : ${[...new Set(pending.map((m) => m.routingKey))].join(', ')}`);
  } catch (err) {
    console.warn(`⚠️  Boîte d'envoi : envoi interrompu (${err.message}), nouvel essai dans ${RETRY_MS / 1000} s`);
  } finally {
    flushing = false;
    if (again) {
      again = false;
      flush();
    }
  }
}

/** Nombre de messages pas encore envoyés (affiché par /health) */
const pendingCount = () => OutboxMessage.countDocuments({ sentAt: null });

function start() {
  timer = setInterval(flush, RETRY_MS);
  timer.unref();
}

function stop() {
  clearInterval(timer);
}

module.exports = { add, flush, pendingCount, start, stop };
