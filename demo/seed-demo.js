/**
 * Données de démonstration de WinL9it, créées À TRAVERS LA GATEWAY, comme par de vrais utilisateurs :
 * comptes, annonces perdues et retrouvées avec photos, correspondances automatiques (RabbitMQ), demandes.
 *
 *   node demo/seed-demo.js            (pile Docker lancée ; Node 18+)
 *   node demo/seed-demo.js --reset    supprime d'abord les comptes @demo.winl9it.tn et leurs annonces
 *
 * Le premier ADMIN est créé par le script du User Service (docker compose exec user-service npm run create-admin).
 * Mot de passe des comptes : DEMO_PASSWORD si elle est définie, sinon tiré au hasard ; il est affiché à la fin et
 * écrit dans demo/comptes-demo.txt (jamais commité). Le port 3000 est ouvert au réseau : pas de mot de passe connu de tous.
 *
 * État préparé pour le scénario de démo (docs/DEMO.md) :
 *   - iPhone d'Amira ↔ trouvé par Bilel      : correspondance PROPOSÉ (demande à faire en direct) ;
 *   - portefeuille de Salma ↔ trouvé par Youssef : demande EN_ATTENTE (à décider par la modératrice) ;
 *   - clés de Karim ↔ trouvées par Bilel     : déjà restituées (historique complet) ;
 *   - veste de Youssef, gourde trouvée par Salma : sans correspondance.
 *
 * Photos : demo/photos/ si l'équipe y a mis une vraie photo du même nom, sinon le dessin de demo/images/.
 */
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const GW = process.env.GATEWAY_URL || 'http://localhost:3000';
const ROOT = path.join(__dirname, '..');
const DOMAIN = '@demo.winl9it.tn';
const ACCOUNTS_FILE = path.join(__dirname, 'comptes-demo.txt');
// Même mot de passe d'une exécution à l'autre : celui du fichier s'il existe (create-admin remplace celui de l'ADMIN)
const previous = fs.existsSync(ACCOUNTS_FILE) && fs.readFileSync(ACCOUNTS_FILE, 'utf8').match(/^Mot de passe de tous les comptes : (\S+)$/m);
const PASSWORD = process.env.DEMO_PASSWORD || (previous && previous[1]) || `WinL9it-${crypto.randomBytes(3).toString('hex')}7`;
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ADMIN = { name: 'Admin WinL9it', email: `admin${DOMAIN}` };
const MODERATOR = { name: 'Mouna Trabelsi (modératrice)', email: `moderatrice${DOMAIN}` };
const USERS = {
  amira: { name: 'Amira Ben Salah', email: `amira${DOMAIN}` },
  bilel: { name: 'Bilel Jaziri', email: `bilel${DOMAIN}` },
  salma: { name: 'Salma Ben Ali', email: `salma${DOMAIN}` },
  youssef: { name: 'Youssef Gharbi', email: `youssef${DOMAIN}` },
  karim: { name: 'Karim Mansour', email: `karim${DOMAIN}` },
};
const PLACES = { esprit: [36.8992, 10.1894], tunis: [36.8008, 10.1806], marsa: [36.8782, 10.3247], ariana: [36.8625, 10.1956], sousse: [35.8256, 10.636] };
const ITEMS = [
  ['lost', 'amira', 'iphone', { title: 'iPhone 13 bleu', description: 'iPhone 13 bleu avec une coque transparente, perdu à la cafétéria du bloc E', category: 'Électronique', place: 'ESPRIT — cafétéria du bloc E', at: 'esprit', date: day(2), photo: 'iphone-perdu.jpg' }],
  ['found', 'bilel', 'iphone', { title: 'iPhone bleu trouvé à ESPRIT', description: 'iPhone 13 bleu trouvé sur une table de la cafétéria, coque transparente', category: 'Électronique', place: 'ESPRIT — cafétéria', at: 'esprit', date: day(1), photo: 'iphone-trouve.jpg', secretDetail: 'Fond d\'écran : une photo de la mer à Sidi Bou Saïd' }],
  ['lost', 'salma', 'wallet', { title: 'Portefeuille en cuir marron', description: 'Portefeuille en cuir marron avec ma carte bancaire et ma carte d\'étudiante', category: 'Portefeuille', place: 'Tunis — avenue Habib Bourguiba', at: 'tunis', date: day(3), photo: 'portefeuille-perdu.jpg' }],
  ['found', 'youssef', 'wallet', { title: 'Portefeuille marron trouvé', description: 'Portefeuille en cuir marron trouvé avec une carte bancaire et une carte d\'étudiante', category: 'Portefeuille', place: 'Tunis — station TGM', at: 'tunis', date: day(2), photo: 'portefeuille-trouve.jpg', secretDetail: 'Carte d\'étudiante ESPRIT au nom de S. Ben Ali' }],
  ['lost', 'karim', 'keys', { title: 'Clés de voiture Renault', description: 'Trousseau de clés de voiture Renault avec un porte-clés en forme de tour Eiffel', category: 'Clés', place: 'La Marsa — plage', at: 'marsa', date: day(6), photo: 'cles-perdues.jpg' }],
  ['found', 'bilel', 'keys', { title: 'Trousseau de clés Renault trouvé', description: 'Clés de voiture Renault trouvées sur la plage avec un porte-clés tour Eiffel', category: 'Clés', place: 'La Marsa — corniche', at: 'marsa', date: day(5), photo: 'cles-trouvees.jpg', secretDetail: 'Une petite clé de cadenas bleue sur le trousseau' }],
  ['lost', 'youssef', 'jacket', { title: 'Veste en jean', description: 'Veste en jean bleu clair taille M oubliée dans le bus 20', category: 'Vêtements', place: 'Ariana — bus 20', at: 'ariana', date: day(4), photo: 'veste-perdue.jpg' }],
  ['found', 'salma', 'bottle', { title: 'Gourde en métal verte', description: 'Gourde verte en métal trouvée sur un banc près de la gare de Sousse', category: 'Autre', place: 'Sousse — gare', at: 'sousse', date: day(1), photo: 'gourde-trouvee.jpg', secretDetail: 'Une petite étoile gravée sous le bouchon' }],
];

/** La vraie photo de l'équipe si elle existe, sinon le dessin fourni avec le projet */
const photoPath = (name) => {
  const real = path.join(__dirname, 'photos', name);
  return fs.existsSync(real) ? real : path.join(__dirname, 'images', name);
};

async function api(method, url, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(GW + url, { method, headers, body: form || (body === undefined ? undefined : JSON.stringify(body)) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${data.message || ''}`);
  return data;
}
const login = async (u) => (await api('POST', '/api/auth/login', { body: { email: u.email, password: PASSWORD } })).data.token;

async function waitFor(label, fn, timeoutMs = 30000) {
  for (const start = Date.now(); Date.now() - start < timeoutMs; await sleep(500)) {
    const v = await fn();
    if (v) return v;
  }
  throw new Error(`délai dépassé : ${label}`);
}

/** Premier ADMIN, par le script du User Service (le seul moyen : une inscription crée toujours un USER) */
function createAdmin() {
  const args = ['compose', 'exec', '-T', 'user-service', 'npm', 'run', '-s', 'create-admin', '--', ADMIN.email, PASSWORD, ADMIN.name];
  const r = spawnSync('docker', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`❌ Impossible de créer l'ADMIN avec Docker (${(r.stderr || r.error || '').toString().trim()})`);
    console.error(`   Lancez : docker compose exec user-service npm run create-admin -- ${ADMIN.email} <motDePasse> "${ADMIN.name}"`);
    console.error('   puis : DEMO_PASSWORD=<motDePasse> node demo/seed-demo.js');
    process.exit(1);
  }
  console.log(`👑 ${r.stdout.trim().split('\n').pop()}`);
}

/** --reset : supprime les comptes de démonstration, leurs annonces, demandes et correspondances */
async function reset(admin) {
  const users = (await api('GET', `/api/users?q=${DOMAIN}&limit=100`, { token: admin })).data.filter((u) => u.email !== ADMIN.email);
  for (const u of users) {
    for (const kind of ['lost-items', 'found-items']) {
      for (const item of (await api('GET', `/api/${kind}?userId=${u._id}&limit=100`)).data) {
        for (const m of (await api('GET', `/api/matches?q=${item._id}&limit=100`)).data) await api('DELETE', `/api/matches/${m._id}`, { token: admin }).catch(() => {});
        await api('DELETE', `/api/${kind}/${item._id}`, { token: admin });
      }
    }
    for (const r of (await api('GET', `/api/verifications?requesterId=${u._id}&limit=100`, { token: admin })).data) {
      await api('DELETE', `/api/verifications/${r._id}`, { token: admin });
    }
    // Ses notifications : seul le destinataire peut les supprimer (même mot de passe que lors de la création)
    const own = await login(u).catch(() => null);
    if (own) {
      for (const n of (await api('GET', '/api/notifications?limit=100', { token: own })).data) await api('DELETE', `/api/notifications/${n._id}`, { token: own });
    }
    await api('DELETE', `/api/users/${u._id}`, { token: admin });
  }
  console.log(`🧹 ${users.length} compte(s) de démonstration supprimé(s), avec leurs annonces et demandes`);
}

async function main() {
  const health = await api('GET', '/health').catch(() => null);
  const missing = ['user-service', 'lost-item-service', 'found-item-service', 'matching-service', 'verification-service', 'notification-service']
    .filter((s) => !health || !health.services[s]);
  if (missing.length) throw new Error(`services indisponibles : ${missing.join(', ')} (docker compose up -d --build)`);

  createAdmin();
  const admin = await login(ADMIN);
  if (process.argv.includes('--reset')) await reset(admin);

  // Comptes : la modératrice est créée par l'ADMIN ; les utilisateurs s'inscrivent eux-mêmes
  try {
    await api('POST', '/api/users', { token: admin, body: { ...MODERATOR, password: PASSWORD, role: 'MODERATOR' } });
    for (const u of Object.values(USERS)) await api('POST', '/api/auth/register', { body: { ...u, password: PASSWORD } });
  } catch (err) {
    if (err.message.includes('409')) throw new Error('données de démonstration déjà présentes : relancez avec --reset');
    throw err;
  }
  const tokens = { moderator: await login(MODERATOR) };
  for (const [key, u] of Object.entries(USERS)) tokens[key] = await login(u);
  console.log(`👥 ${Object.keys(USERS).length + 2} comptes : 1 ADMIN, 1 MODERATOR, ${Object.keys(USERS).length} USER`);

  // Annonces + photos
  const ids = {};
  for (const [kind, owner, pair, item] of ITEMS) {
    const base = kind === 'lost' ? '/api/lost-items' : '/api/found-items';
    const { photo, at, ...fields } = item;
    const [lat, lng] = PLACES[at];
    const created = (await api('POST', base, { token: tokens[owner], body: { ...fields, location: { lat, lng } } })).data;
    const form = new FormData();
    form.append('photo', new Blob([fs.readFileSync(photoPath(photo))], { type: 'image/jpeg' }), photo);
    await api('POST', `${base}/${created._id}/media`, { token: tokens[owner], form });
    ids[`${pair}.${kind}`] = created._id;
  }
  console.log(`📦 ${ITEMS.length} annonces publiées, avec photos`);

  // Correspondances automatiques (Matching Service, par RabbitMQ)
  const matches = {};
  for (const pair of ['iphone', 'wallet', 'keys']) {
    matches[pair] = await waitFor(`correspondance ${pair}`, async () =>
      (await api('GET', `/api/matches?q=${ids[`${pair}.lost`]}`)).data.find((m) => m.foundItemId === ids[`${pair}.found`]));
  }
  console.log(`🔎 Correspondances automatiques : ${Object.entries(matches).map(([k, m]) => `${k} (score ${m.score})`).join(', ')}`);

  // Portefeuille : demande en attente ; clés : demande approuvée puis objet remis
  await api('POST', '/api/verifications', { token: tokens.salma, body: { matchId: matches.wallet._id, proof: 'Il contient ma carte d\'étudiante ESPRIT à mon nom, Salma Ben Ali' } });
  const keys = (await api('POST', '/api/verifications', { token: tokens.karim, body: { matchId: matches.keys._id, proof: 'Il y a une petite clé de cadenas bleue sur mon trousseau' } })).data;
  await api('PATCH', `/api/verifications/${keys._id}/status`, { token: tokens.moderator, body: { status: 'APPROUVÉE', comment: 'La clé de cadenas bleue correspond au détail secret' } });
  await waitFor('clés CONFIRMÉ', async () => (await api('GET', `/api/matches/${matches.keys._id}`)).data.status === 'CONFIRMÉ');
  await api('PATCH', `/api/verifications/${keys._id}/status`, { token: tokens.moderator, body: { status: 'RESTITUÉE', comment: 'Clés remises à Karim au commissariat de La Marsa' } });
  await waitFor('clés RESTITUÉ', async () => (await api('GET', `/api/matches/${matches.keys._id}`)).data.status === 'RESTITUÉ');
  console.log('📝 Demandes : portefeuille EN_ATTENTE, clés RESTITUÉE (annonces fermées)');

  const lines = [
    `Comptes de démonstration WinL9it (${new Date().toLocaleString('fr-FR')}) — ${GW}`,
    `Mot de passe de tous les comptes : ${PASSWORD}`,
    '',
    `ADMIN      ${ADMIN.email}`,
    `MODERATOR  ${MODERATOR.email}`,
    ...Object.values(USERS).map((u) => `USER       ${u.email}  (${u.name})`),
  ];
  fs.writeFileSync(ACCOUNTS_FILE, lines.join('\n') + '\n');
  console.log(`\n${lines.join('\n')}\n\n(écrit dans demo/comptes-demo.txt, jamais commité)`);
}

main().catch((err) => {
  console.error(`❌ ${err.message}`);
  process.exit(1);
});
