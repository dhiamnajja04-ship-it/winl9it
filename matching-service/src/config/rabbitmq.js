const amqp = require('amqplib');
const mongoose = require('mongoose');
const InvalidMessage = require('../messaging/InvalidMessage');
const { rabbitmqUrl } = require('./rabbitmqUrl');

/**
 * RabbitMQ — réception des événements des autres services.
 *   Exchange « winl9it.events » (topic, durable) → file durable « matching-service.items »,
 *   liée aux clés de messaging/dispatch.js (objets publiés, supprimés…). La file est PARTAGÉE : avec plusieurs
 *   instances, chaque message est traité par une seule d'entre elles.
 *
 * - ack seulement après le traitement : si l'instance s'arrête avant, RabbitMQ redonne le message ;
 * - message invalide → file « matching-service.items.errors » (avec la raison), puis ack :
 *   il ne bloque pas les messages suivants ;
 * - MongoDB injoignable → message remis dans la file 5 s plus tard (il n'est pas perdu) ;
 * - RabbitMQ éteint : le service continue et réessaie toutes les 5 s.
 * Publication (match.created) : par la boîte d'envoi (messaging/outbox.js), sur le même canal « confirm ».
 */
const URL = rabbitmqUrl(); // identifiants lus dans .env (RABBITMQ_USER / RABBITMQ_PASS)
const EXCHANGE = 'winl9it.events';
const QUEUE = 'matching-service.items';
const ERROR_QUEUE = 'matching-service.items.errors';
const RETRY_MS = 5000;

let connection = null;
let channel = null;
let routingKeys = []; // clés liées à la file : données par server.js (messaging/dispatch.js)
let onConnect = null; // appelé à chaque connexion : la boîte d'envoi envoie ses messages en attente
let timer = null;
let stopping = false;

/** Programme une nouvelle tentative de connexion (une seule à la fois) */
function retry(handler) {
  clearTimeout(timer);
  if (stopping) return;
  timer = setTimeout(() => connect(handler), RETRY_MS);
  timer.unref();
}

async function connect(handler) {
  try {
    connection = await amqp.connect(URL, { timeout: 5000 });
    connection.on('error', (err) => console.warn(`⚠️  RabbitMQ : ${err.message}`));
    connection.on('close', () => {
      connection = channel = null;
      if (stopping) return;
      console.warn(`⚠️  RabbitMQ : connexion perdue, nouvel essai dans ${RETRY_MS / 1000} s`);
      retry(handler);
    });

    // Canal « confirm » : RabbitMQ confirme chaque message déposé dans la file d'erreurs
    const ch = await connection.createConfirmChannel();
    ch.on('error', (err) => console.warn(`⚠️  RabbitMQ (canal) : ${err.message}`));
    // Canal fermé seul (erreur de canal) : on refait toute la connexion, sinon plus rien n'est consommé
    ch.on('close', () => { if (!stopping && connection) connection.close().catch(() => {}); });
    await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
    await ch.assertQueue(QUEUE, { durable: true });
    await ch.assertQueue(ERROR_QUEUE, { durable: true });
    for (const key of routingKeys) await ch.bindQueue(QUEUE, EXCHANGE, key);
    await ch.prefetch(1); // un message à la fois par instance : répartition équitable
    // ack / nack sur le canal qui a reçu le message (ch), pas sur un canal créé après une reconnexion
    await ch.consume(QUEUE, (msg) => onMessage(ch, msg, handler));
    channel = ch;
    console.log(`✅ RabbitMQ connecté : file ${QUEUE} ← ${EXCHANGE} (${routingKeys.join(', ')})`);
    if (onConnect) onConnect();
  } catch (err) {
    // err.message est vide quand plusieurs adresses échouent (localhost = IPv4 + IPv6) : on affiche alors le code
    console.warn(`⚠️  RabbitMQ injoignable (${err.message || err.code}) : nouvel essai dans ${RETRY_MS / 1000} s`);
    if (connection) connection.close().catch(() => {}); // l'événement « close » relancera retry()
    else retry(handler);
  }
}

/** Dépose le message dans la file d'erreurs, avec la raison dans l'en-tête x-error */
function toErrorQueue(ch, msg, reason) {
  return new Promise((resolve, reject) => {
    ch.sendToQueue(ERROR_QUEUE, msg.content, {
      persistent: true,
      contentType: msg.properties.contentType,
      headers: { ...msg.properties.headers, 'x-error': reason, 'x-routing-key': msg.fields.routingKey, 'x-failed-at': new Date().toISOString() },
    }, (err) => (err ? reject(err) : resolve()));
  });
}

// MongoDB coupé : erreur passagère, le message sera retraité plus tard.
// Un message invalide ne l'est jamais : il va dans la file d'erreurs, même si MongoDB est coupé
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
    const s = await handler(key, msg.content);
    if (typeof s === 'string') { // résumé déjà rédigé (annonce supprimée…)
      console.log(`📨 ${key} : ${s}`);
      safe(() => ch.ack(msg));
      return;
    }
    const created = s.created.map((m) => `${m.lostItemId} ↔ ${m.foundItemId} (score ${m.score})`).join(', ');
    console.log(`📨 ${key} ${s.itemId} : ${s.compared} comparé(s), ${s.created.length} correspondance(s) créée(s)` +
      `${created ? ` [${created}]` : ''}, ${s.belowThreshold} sous le seuil, ${s.skipped} ignorée(s)`);
    safe(() => ch.ack(msg));
  } catch (err) {
    if (isTransient(err)) {
      console.warn(`⚠️  ${key} : MongoDB injoignable, message remis dans la file dans ${RETRY_MS / 1000} s`);
      setTimeout(() => safe(() => ch.nack(msg, false, true)), RETRY_MS);
      return;
    }
    // Message invalide (ou erreur inattendue) : file d'erreurs, pour ne pas bloquer la file principale
    const reason = err instanceof InvalidMessage ? err.message : `erreur inattendue : ${err.message}`;
    console.warn(`🚫 ${key} : message refusé (${reason}) → ${ERROR_QUEUE}`);
    try {
      await toErrorQueue(ch, msg, reason);
      safe(() => ch.ack(msg));
    } catch (e) {
      setTimeout(() => safe(() => ch.nack(msg, false, true)), RETRY_MS);
    }
  }
}

/** Publie un message (JSON, persistant) ; la promesse se termine quand RabbitMQ l'a confirmé (match.created) */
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

/** Démarre la réception des messages ; ne lève jamais d'erreur (RabbitMQ peut être éteint) */
async function start(handler, { keys, whenConnected = null }) {
  routingKeys = keys;
  onConnect = whenConnected;
  stopping = false;
  await connect(handler);
}

/** Arrêt propre : les messages non confirmés (ack) retournent dans la file */
async function stop() {
  stopping = true;
  clearTimeout(timer);
  if (connection) await connection.close().catch(() => {});
}

/** État pour /health (information seulement : /health ne dépend pas de RabbitMQ) */
const status = () => (channel ? 'UP' : 'DOWN');
const isConnected = () => Boolean(channel);

module.exports = { start, stop, publish, status, isConnected, EXCHANGE, QUEUE, ERROR_QUEUE };
