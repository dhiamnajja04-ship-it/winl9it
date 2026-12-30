/**
 * Chemins avec « \ » : la gateway doit répondre 400.
 *
 * Postman (newman) remplace lui-même « \ » par « / » avant d'envoyer : ce test utilise donc le module http de
 * Node, qui envoie le chemin tel quel. Sans la correction, PATCH /api/matches/<id>\status échappait à la règle
 * des rôles de la gateway (Express n'y reconnaît pas /:id/status), puis le proxy changeait « \ » en « / » :
 * un USER confirmait une correspondance.
 *
 *   node tests/securite/antislash.test.js          (la pile Docker et les tokens de test doivent exister)
 *   … --json <fichier>                              (résultat pour run-all.js)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const TOKENS = Object.fromEntries(
  require(path.join(__dirname, '../../gateway/postman/tokens.postman_globals.json')).values.map((v) => [v.key, v.value])
);
const BS = '\\'; // un seul caractère « \ »

let requests = 0;
let passed = 0;
let failed = 0;
function check(label, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? '✔' : '✘'} ${label}${ok ? '' : ` — ${detail}`}`);
}

// Requête brute vers la gateway (le chemin n'est ni encodé ni normalisé)
function send(method, urlPath, token, body) {
  requests++;
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const headers = {};
    if (token) headers.Authorization = `Bearer ${TOKENS[token]}`;
    if (data) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) });
    const req = http.request({ host: 'localhost', port: 3000, method, path: urlPath, headers }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch (e) { /* pas du JSON */ }
        resolve({ status: res.statusCode, body: json, text });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const refused = (r) => r.status === 400 && /Chemin invalide/.test(r.body && r.body.message);
const show = (r) => `${r.status} ${r.text.slice(0, 120)}`;

(async () => {
  console.log('Chemins avec « \\ » → 400');
  const id = () => require('crypto').randomBytes(12).toString('hex');
  const created = await send('POST', '/api/matches', 'token_ADMIN', {
    lostItemId: id(), foundItemId: id(), category: 'Autre', notes: 'GW-antislash',
    criteria: { categoryScore: 100, descriptionScore: 50, locationScore: 50, dateScore: 50 },
  });
  check('ADMIN crée une correspondance → 201', created.status === 201, show(created));
  if (created.status !== 201) process.exit(1);
  const m = created.body.data._id;

  const r1 = await send('PATCH', `/api/matches/${m}${BS}status`, 'token_USER', { status: 'CONFIRMÉ', comment: 'USER' });
  check('USER PATCH /api/matches/<id>\\status → 400', refused(r1), show(r1));
  const r2 = await send('PATCH', `/api/matches/${m}${BS}status`, 'token_MODERATOR', { status: 'CONFIRMÉ', comment: 'MOD' });
  check('Même un MODERATOR : /api/matches/<id>\\status → 400', refused(r2), show(r2));
  const r3 = await send('PATCH', `/api/verifications/${id()}${BS}status`, 'token_USER', { status: 'APPROUVÉE' });
  check('USER PATCH /api/verifications/<id>\\status → 400', refused(r3), show(r3));
  const r4 = await send('DELETE', `/api/matches/${m}${BS}`, 'token_USER');
  check('USER DELETE /api/matches/<id>\\ → 400', refused(r4), show(r4));

  const after = await send('GET', `/api/matches/${m}`);
  check('La correspondance est toujours PROPOSÉ', after.status === 200 && after.body.data.status === 'PROPOSÉ',
    after.status === 200 ? `statut ${after.body.data.status}` : show(after));
  const del = await send('DELETE', `/api/matches/${m}`, 'token_ADMIN');
  check('Nettoyage : ADMIN supprime la correspondance → 200', del.status === 200, show(del));

  console.log(`\nRésultat : ${passed} réussie(s), ${failed} échouée(s)`);
  const out = process.argv.indexOf('--json');
  if (out > 0) fs.writeFileSync(process.argv[out + 1], JSON.stringify({ requests, assertions: passed + failed, failed }));
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error(`✘ ${err.message}`);
  process.exit(1);
});
