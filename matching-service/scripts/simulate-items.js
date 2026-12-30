/**
 * Simule les messages du Lost Item Service et du Found Item Service (en attendant Feres et Aymen).
 * Publie sur l'exchange « winl9it.events » (topic, durable), clés lost-item.created / found-item.created.
 *
 *   npm run simulate                → match    : un objet perdu + l'objet retrouvé correspondant (score élevé)
 *   npm run simulate -- faible      → faible   : même catégorie mais loin et différents (score < seuil)
 *   npm run simulate -- doublon     → doublon  : chaque message envoyé deux fois (aucun doublon attendu)
 *   npm run simulate -- invalide    → invalide : 3 messages invalides (file d'erreurs) puis une paire valide
 *   npm run simulate -- lot 10      → lot      : 10 paires d'objets différents (test avec plusieurs instances)
 *
 * Les objets d'un lancement précédent restent en base : un objet identique publié de nouveau
 * (même description, même endroit) leur correspond aussi, c'est normal.
 */
require('dotenv').config();
const amqp = require('amqplib');
const { rabbitmqUrl, hidePassword } = require('../src/config/rabbitmqUrl');

const URL = rabbitmqUrl(); // RABBITMQ_USER / RABBITMQ_PASS du fichier .env
const EXCHANGE = 'winl9it.events';
const [scenario = 'match', countArg] = process.argv.slice(2);
const RUN = Date.now().toString(36).toUpperCase(); // ids uniques à chaque lancement

// Lieux (lat, lng)
const ESPRIT = { lat: 36.8992, lng: 10.1894 };
const BLOC_B = { lat: 36.9001, lng: 10.1889 };
const MARSA = { lat: 36.8782, lng: 10.3247 };
const TUNIS = { lat: 36.8008, lng: 10.18 };

const lost = (id, category, description, location, date, userId = 'USER-001') =>
  ({ key: 'lost-item.created', body: { id, category, description, location, date, userId } });
const found = (id, category, description, location, date, userId = 'USER-002') =>
  ({ key: 'found-item.created', body: { id, category, description, location, date, userId } });

/** Une paire qui doit donner une correspondance (même objet, même endroit, 1 jour d'écart) */
const goodPair = (ref) => [
  lost(`${ref}-L`, 'Électronique', 'iPhone 14 noir avec coque rouge perdu à la cafétéria', ESPRIT, '2026-12-20'),
  found(`${ref}-F`, 'Électronique', 'iPhone noir coque rouge trouvé sur une table de la cafétéria', BLOC_B, '2026-12-21'),
];

// Lot : 10 objets différents, chacun à un endroit (≈ 65 km d'écart) et à une date (40 jours d'écart)
// qui lui sont propres → seule la paire prévue correspond, pas les objets entre eux
const OBJETS = [
  ['Électronique', 'Casque audio Sony noir', 'Casque Sony noir'],
  ['Accessoires', 'Sac à dos Eastpak gris', 'Sac Eastpak gris'],
  ['Clés', 'Trousseau de clés Renault', 'Clés Renault avec trousseau'],
  ['Portefeuille', 'Portefeuille en cuir marron', 'Portefeuille cuir marron'],
  ['Documents', 'Carte étudiant au nom de Amine', 'Carte étudiant Amine'],
  ['Vêtements', 'Manteau beige long', 'Manteau long beige'],
  ['Autre', 'Parapluie rouge pliable', 'Parapluie pliable rouge'],
  ['Électronique', 'Tablette Samsung blanche', 'Tablette blanche Samsung'],
  ['Accessoires', 'Montre Casio dorée', 'Montre dorée Casio'],
  ['Clés', 'Clé USB Kingston 64 Go', 'Clé USB Kingston'],
];
function lotPair(ref, i) {
  const [category, lostText, foundText] = OBJETS[i % OBJETS.length];
  const place = { lat: 33 + (i % OBJETS.length) * 0.6, lng: 9 + (i % 3) * 0.8 };
  const day = new Date(Date.UTC(2026, 0, 1) + (i % OBJETS.length) * 40 * 86400000);
  const next = new Date(day.getTime() + 86400000);
  return [
    lost(`${ref}-L`, category, `${lostText} perdu`, place, day.toISOString().slice(0, 10)),
    found(`${ref}-F`, category, `${foundText} trouvé`, place, next.toISOString().slice(0, 10)),
  ];
}

const SCENARIOS = {
  match: () => goodPair(`SIM-${RUN}`),
  faible: () => [
    lost(`SIM-${RUN}-L`, 'Vêtements', 'Veste en jean bleue taille M', MARSA, '2026-12-01'),
    found(`SIM-${RUN}-F`, 'Vêtements', 'Écharpe rouge en laine', TUNIS, '2026-12-19'),
  ],
  doublon: () => goodPair(`SIM-${RUN}`).flatMap((m) => [m, m]),
  invalide: () => [
    { key: 'lost-item.created', raw: '{ ceci n\'est pas du JSON' },
    { key: 'found-item.created', body: { id: `SIM-${RUN}-X1` } }, // champs manquants
    found(`SIM-${RUN}-X2`, 'Bijoux', 'Bague en or', ESPRIT, '2026-12-21'), // catégorie inconnue
    ...goodPair(`SIM-${RUN}`), // les messages valides suivants sont traités normalement
  ],
  lot: () => Array.from({ length: Number(countArg) || 10 }, (_, i) => lotPair(`SIM-${RUN}-${i + 1}`, i)).flat(),
};

(async () => {
  if (!SCENARIOS[scenario]) {
    console.error(`❌ Scénario inconnu : ${scenario} (match, faible, doublon, invalide, lot)`);
    process.exit(1);
  }
  const messages = SCENARIOS[scenario]();

  const connection = await amqp.connect(URL).catch((err) => {
    console.error(`❌ RabbitMQ injoignable (${hidePassword(URL)}) : ${err.message || err.code || err}`);
    process.exit(1);
  });
  const channel = await connection.createConfirmChannel();
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  // mandatory : RabbitMQ renvoie le message si aucune file n'est liée (matching-service jamais démarré)
  let unroutable = 0;
  channel.on('return', () => unroutable++);

  for (const m of messages) {
    const content = Buffer.from(m.raw !== undefined ? m.raw : JSON.stringify(m.body));
    channel.publish(EXCHANGE, m.key, content, { persistent: true, mandatory: true, contentType: 'application/json', appId: 'simulate-items' });
    console.log(`📤 ${m.key.padEnd(18)} ${m.raw !== undefined ? '(texte invalide)' : JSON.stringify(m.body)}`);
  }
  await channel.waitForConfirms(); // RabbitMQ a bien reçu tous les messages
  await connection.close();

  console.log(`\n✅ ${messages.length} message(s) publié(s) sur ${EXCHANGE} (scénario « ${scenario} », lot ${RUN})`);
  if (unroutable) console.warn(`⚠️  ${unroutable} message(s) sans file : démarrer matching-service au moins une fois (il crée sa file)`);
  console.log(`   Vérifier : GET /api/matches?q=SIM-${RUN}`);
})();
