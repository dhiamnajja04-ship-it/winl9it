const amqp = require('amqplib');
const mongoose = require('mongoose');
const InvalidMessage = require('../messaging/InvalidMessage');
const { rabbitmqUrl } = require('./rabbitmqUrl');

/**
 * RabbitMQ — exchange « winl9it.events » (topic, durable), le même pour tous les services.
 *  - Publication : canal « confirm » → RabbitMQ confirme chaque message (utilisé par la boîte d'envoi, outbox.js).
 *  - Réception : file durable du service (PARTAGÉE entre ses instances : un message est traité une seule fois),
 *    + une file d'erreurs « <file>.errors » pour les messages invalides.
 *  - ack seulement après le traitement ; MongoDB injoignable → message remis dans la file 5 s plus tard.
 *  - RabbitMQ éteint : le service continue et réessaie toutes les 5 s.
 */
const URL = rabbitmqUrl(); // identifiants lus dans .env (RABBITMQ_USER / RABBITMQ_PASS)
const EXCHANGE = 'winl9it.events';
const RETRY_MS = 5000;

let config = {}; // { queue, routingKeys, handler, onConnect }
let connection = null;
let channel = null;
let timer = null;
let stopping = false;

/** Programme une nouvelle tentative de connexion (une seule à la fois) */
function retry() {
  clearTimeout(timer);
  if (stopping) return;
  timer = setTimeout(connect, RETRY_MS);
  timer.unref();
}

async function connect() {
  try {
    connection = await amqp.connect(URL, { timeout: 5000 });
    connection.on('error', (err) => console.warn(`⚠️  RabbitMQ : ${err.message}`));
    connection.on('close', () => {
      connection = channel = null;
      if (stopping) return;
      console.warn(`⚠️  RabbitMQ : connexion perdue, nouvel essai dans ${RETRY_MS / 1000} s`);
      retry();
    });

    const ch = await connection.createConfirmChannel();
    ch.on('error', (err) => console.warn(`⚠️  RabbitMQ (canal) : ${err.message}`));
    // Canal fermé seul (erreur de canal) : on refait toute la connexion
    ch.on('close', () => { if (!stopping && connection) connection.close().catch(() => {}); });
    await ch.assertExchange(EXCHANGE, 'topic', { durable: true });

    const { queue, routingKeys = [], handler } = config;
    if (queue) {
      await ch.assertQueue(queue, { durable: true });
      await ch.assertQueue(`${queue}.errors`, { durable: true });
      for (const key of routingKeys) await ch.bindQueue(queue, EXCHANGE, key);
      await ch.prefetch(1); // un message à la fois par instance
      await ch.consume(queue, (msg) => onMessage(ch, msg, handler));
    }
    channel = ch;
    console.log(`✅ RabbitMQ connecté${queue ? ` : file ${queue} ← ${routingKeys.join(', ')}` : ''}`);
    if (config.onConnect) config.onConnect(); // ex. envoyer les messages restés dans la boîte d'envoi
  } catch (err) {
    // err.message est vide quand plusieurs adresses échouent (localhost = IPv4 + IPv6) : on affiche alors le code
    console.warn(`⚠️  RabbitMQ injoignable (${err.message || err.code}) : nouvel essai dans ${RETRY_MS / 1000} s`);
    if (connection) connection.close().catch(() => {}); // l'événement « close » relancera retry()
    else retry();
  }
}

/** Publie un message (JSON, persistant) ; la promesse se termine quand RabbitMQ l'a confirmé */
function publish(routingKey, payload) {
  return new Promise((resolve, reject) => {
    if (!channel) return reject(new Error('RabbitMQ non connecté'));
    try {
      channel.publish(EXCHANGE, routingKey, Buffer.from(JSON.stringify(payload)),
        { persistent: true, contentType: 'application/json' },
        (err) => (err ? reject(err) : resolve()));
    } catch (err) {
      reject(err); // canal fermé entre-temps
    }
  });
}

/** Dépose le message dans la file d'erreurs, avec la raison dans l'en-tête x-error */
function toErrorQueue(ch, msg, reason) {
  return new Promise((resolve, reject) => {
    ch.sendToQueue(`${config.queue}.errors`, msg.content, {
      persistent: true,
      contentType: msg.properties.contentType,
      headers: { ...msg.properties.headers, 'x-error': reason, 'x-routing-key': msg.fields.routingKey, 'x-failed-at': new Date().toISOString() },
    }, (err) => (err ? reject(err) : resolve()));
  });
}

// MongoDB coupé : erreur passagère, le message sera retraité. Un message invalide ne l'est jamais.
const isTransient = (err) => !(err instanceof InvalidMessage) &&
  (mongoose.connection.readyState !== 1 || ['MongoServerSelectionError', 'MongoNetworkError', 'MongoNotConnectedError'].includes(err.name));

// ack / nack sur un canal fermé (RabbitMQ coupé pendant le traitement) : RabbitMQ redonnera le message
const safe = (fn) => { try { fn(); } catch (e) { /* canal fermé */ } };

async function onMessage(ch, msg, handler) {
  if (!msg) { // consommateur annulé par RabbitMQ (file supprimée) : on se reconnecte
    if (connection) connection.close().catch(() => {});
    return;
  }
  const key = msg.fields.routingKey;
  try {
    const summary = await handler(key, msg.content);
    console.log(`📨 ${key} : ${summary}`);
    safe(() => ch.ack(msg));
  } catch (err) {
    if (isTransient(err)) {
      console.warn(`⚠️  ${key} : MongoDB injoignable, message remis dans la file dans ${RETRY_MS / 1000} s`);
      setTimeout(() => safe(() => ch.nack(msg, false, true)), RETRY_MS);
      return;
    }
    const reason = err instanceof InvalidMessage ? err.message : `erreur inattendue : ${err.message}`;
    console.warn(`🚫 ${key} : message refusé (${reason}) → ${config.queue}.errors`);
    try {
      await toErrorQueue(ch, msg, reason);
      safe(() => ch.ack(msg));
    } catch (e) {
      setTimeout(() => safe(() => ch.nack(msg, false, true)), RETRY_MS);
    }
  }
}

/** Démarre RabbitMQ ; ne lève jamais d'erreur (RabbitMQ peut être éteint) */
async function start(options) {
  config = options || {};
  stopping = false;
  await connect();
}

/** Arrêt propre : les messages non confirmés (ack) retournent dans la file */
async function stop() {
  stopping = true;
  clearTimeout(timer);
  if (connection) await connection.close().catch(() => {});
}

const isConnected = () => Boolean(channel);
/** État pour /health (information seulement : /health ne dépend que de MongoDB) */
const status = () => (channel ? 'UP' : 'DOWN');

module.exports = { start, stop, publish, isConnected, status, EXCHANGE };
