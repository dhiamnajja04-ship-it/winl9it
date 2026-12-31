/**
 * Génère des tokens JWT de test (HS256) en attendant le User Service d'Adem.
 * Ils sont signés avec le JWT_SECRET de gateway/.env, comme le fera le User Service.
 *
 *   npm run token                → un token par rôle (USER, MODERATOR, ADMIN), valable 2 h
 *   npm run token -- --expired   → les mêmes, déjà expirés (pour tester le 401)
 *   npm run token -- --postman   → postman/tokens.postman_globals.json pour newman (jamais commité)
 */
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');

const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) {
  console.error('❌ JWT_SECRET manquant ou trop court dans gateway/.env (voir .env.example)');
  process.exit(1);
}

const VALIDITY_S = 2 * 3600;
const now = () => Math.floor(Date.now() / 1000);

/** Token { sub, role, exp } signé en HS256 */
function sign(sub, role, { expired = false, secret = SECRET } = {}) {
  const exp = expired ? now() - 60 : now() + VALIDITY_S;
  return jwt.sign({ sub, role, exp }, secret, { algorithm: 'HS256', noTimestamp: true });
}

const BY_ROLE = [
  ['USER-001', 'USER'],
  ['MOD-001', 'MODERATOR'],
  ['ADMIN-001', 'ADMIN'],
];

// Utilisateurs de la collection Postman du Matching Service (avis, publications, j'aime, commentaires) :
// chacun a son token, pour que l'identité imposée par la gateway soit la même que dans les tests
const TEST_USERS = ['USER-001', 'USER-002', 'USER-003', 'USER-A', 'USER-B', 'USER-C', 'USER-D'];

const args = process.argv.slice(2);

if (args.includes('--postman')) {
  const values = {
    token_default: sign('ADMIN-001', 'ADMIN'), // requêtes sans utilisateur (correspondances, suppressions)
    token_USER: sign('USER-001', 'USER'),
    token_USER2: sign('USER-002', 'USER'),
    token_MODERATOR: sign('MOD-001', 'MODERATOR'),
    token_ADMIN: sign('ADMIN-001', 'ADMIN'),
    token_expired: sign('USER-001', 'USER', { expired: true }),
    token_invalid: sign('USER-001', 'USER', { secret: 'un-autre-secret-que-celui-de-la-gateway-donc-refuse' }),
  };
  for (const id of TEST_USERS) values[`token_${id}`] = sign(id, 'USER');

  const file = path.join(__dirname, '..', 'postman', 'tokens.postman_globals.json');
  const globals = {
    name: 'WinL9it - Tokens de test',
    values: Object.entries(values).map(([key, value]) => ({ key, value, type: 'secret', enabled: true })),
    _postman_variable_scope: 'globals',
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(globals, null, 2));
  console.log(`✅ ${globals.values.length} tokens écrits dans ${path.relative(process.cwd(), file)} (valables 2 h)`);
} else {
  const expired = args.includes('--expired');
  for (const [sub, role] of BY_ROLE) {
    console.log(`${role} (${sub})${expired ? ' — déjà expiré' : ' — valable 2 h'}`);
    console.log(`${sign(sub, role, { expired })}\n`);
  }
}
