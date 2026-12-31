/**
 * Lance toutes les collections Postman (newman), puis les scripts Node de tests/securite/, à travers la gateway,
 * et affiche un tableau des résultats.
 * La pile Docker doit tourner, et les tokens de test exister (cd gateway && npm run token -- --postman).
 *
 *   cd tests && npm install          (une fois : newman et playwright-core)
 *   npm run all                      → toutes les collections via http://localhost:3000
 *   npm run all:3004                 → en plus : Matching Service seul sur http://localhost:3004
 *
 * Les tests 429 (limite de requêtes) et 503 (service arrêté) demandent de changer la configuration :
 * voir tests/README.md.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// newman lancé directement par Node (sans shell) : les noms de dossiers avec espaces ou « — » restent intacts
const NEWMAN = require.resolve('newman/bin/newman.js');
const TOKENS = 'gateway/postman/tokens.postman_globals.json';
const ENV = 'matching-service/postman/WinL9it-Local.postman_environment.json';
const SECURITY = ['1. Lecture publique et routes', '2. JWT — 401', '3. Rôles — 403', '4. Identité (X-User-Id)',
  '5. Avis et publications : auteur, MODERATOR, ADMIN', '8. Chemins avec « %5C » — 400'];
// Tests écrits en Node (et non en Postman) : newman ne sait pas envoyer certains chemins tels quels
const SCRIPTS = [['Chemins avec « \\ » (Node)', 'tests/securite/antislash.test.js']];

const RUNS = [
  ['User Service', 'user-service/postman/WinL9it-User-Service.postman_collection.json'],
  ['Lost Item Service', 'lost-item-service/postman/WinL9it-Lost-Item-Service.postman_collection.json'],
  ['Found Item Service', 'found-item-service/postman/WinL9it-Found-Item-Service.postman_collection.json'],
  ['Verification Service', 'verification-service/postman/WinL9it-Verification-Service.postman_collection.json'],
  ['Rendez-vous et discussion', 'verification-service/postman/WinL9it-Discussion.postman_collection.json'],
  ['Notification Service', 'notification-service/postman/WinL9it-Notification-Service.postman_collection.json'],
  ['Matching Service (via 3000)', 'matching-service/postman/WinL9it-Matching-Service.postman_collection.json', ['-e', ENV, '--env-var', 'baseUrl=http://localhost:3000']],
  ['Corrections de la revue (via 3000)', 'matching-service/postman/WinL9it-Matching-Service-Revue.postman_collection.json', ['-e', ENV, '--env-var', 'baseUrl=http://localhost:3000']],
  ['Sécurité de la gateway (1 à 5, 8)', 'gateway/postman/WinL9it-Gateway-Securite.postman_collection.json', SECURITY.flatMap((f) => ['--folder', f])],
  ['Parcours complet', 'tests/parcours/WinL9it-Parcours.postman_collection.json'],
];
if (process.argv.includes('--3004')) {
  RUNS.push(['Matching Service seul (3004)', 'matching-service/postman/WinL9it-Matching-Service.postman_collection.json', ['-e', ENV]]);
  RUNS.push(['Corrections de la revue (3004)', 'matching-service/postman/WinL9it-Matching-Service-Revue.postman_collection.json', ['-e', ENV]]);
}

if (!fs.existsSync(path.join(ROOT, TOKENS))) {
  console.error(`❌ ${TOKENS} manquant : cd gateway && npm run token -- --postman`);
  process.exit(1);
}

const results = [];
for (const [name, collection, extra = []] of RUNS) {
  const report = path.join(os.tmpdir(), `winl9it-${Date.now()}.json`);
  process.stdout.write(`▶ ${name}… `);
  // Le 3004 n'a pas de tokens : le script de la collection n'en ajoute pas sans les variables globales
  const globals = name.includes('3004') ? [] : ['-g', TOKENS];
  spawnSync(process.execPath, [NEWMAN, 'run', collection, ...globals, ...extra, '--reporters', 'json', '--reporter-json-export', report],
    { cwd: ROOT, stdio: 'ignore' });
  if (!fs.existsSync(report)) {
    console.log('impossible de lancer newman');
    results.push({ name, requests: '-', assertions: '-', failed: '?' });
    continue;
  }
  const { stats } = JSON.parse(fs.readFileSync(report, 'utf8')).run;
  fs.unlinkSync(report);
  const failed = stats.assertions.failed + stats.requests.failed;
  console.log(failed ? `❌ ${failed} échec(s)` : '✅');
  results.push({ name, requests: stats.requests.total, assertions: stats.assertions.total, failed });
}

// Scripts Node : ils écrivent leur résultat ({ requests, assertions, failed }) dans un fichier JSON
for (const [name, script] of SCRIPTS) {
  const report = path.join(os.tmpdir(), `winl9it-${Date.now()}.json`);
  process.stdout.write(`▶ ${name}… `);
  spawnSync(process.execPath, [script, '--json', report], { cwd: ROOT, stdio: 'ignore' });
  if (!fs.existsSync(report)) {
    console.log('impossible de lancer le script');
    results.push({ name, requests: '-', assertions: '-', failed: '?' });
    continue;
  }
  const r = JSON.parse(fs.readFileSync(report, 'utf8'));
  fs.unlinkSync(report);
  console.log(r.failed ? `❌ ${r.failed} échec(s)` : '✅');
  results.push({ name, ...r });
}

console.log('\n| Collection | Requêtes | Assertions | Échecs |\n|---|---|---|---|');
for (const r of results) console.log(`| ${r.name} | ${r.requests} | ${r.assertions} | ${r.failed} |`);
const total = results.reduce((s, r) => s + (Number(r.assertions) || 0), 0);
const failures = results.reduce((s, r) => s + (Number(r.failed) || 0) + (r.failed === '?' ? 1 : 0), 0);
console.log(`\nTotal : ${total} assertions, ${failures} échec(s)`);
process.exit(failures ? 1 : 0);
