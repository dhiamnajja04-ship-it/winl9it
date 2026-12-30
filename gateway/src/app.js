const path = require('path');
const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const { ROUTES, DOCS } = require('./routes');
const { healthyInstances, pickInstance } = require('./config/consul');
const logger = require('./middlewares/logger');
const { rateLimiter, loginLimiter } = require('./middlewares/rateLimit');
const { authenticate, requireRole } = require('./middlewares/auth');

const app = express();

// ⚠️ Pas de express.json() avant le proxy : la gateway ne lit pas le corps des requêtes,
// elle le transmet tel quel. S'il était déjà lu, le proxy n'aurait plus rien à envoyer
// et les POST / PUT resteraient bloqués.

app.use(logger); // en premier : même les réponses 401, 404 et 429 sont journalisées
app.use(rateLimiter); // 429 au-delà du seuil, par IP
app.post('/api/auth/login', loginLimiter); // 429 après trop de connexions ratées (devinette de mots de passe)

// Chemin contenant « // », « \ » ou « %5C » (un « \ » encodé) refusé : le proxy fusionne « // » en « / » et
// change « \ » en « / » (url.parse), donc la gateway et le service ne verraient pas le même chemin
// (DELETE /api/matches//:id et PATCH /api/matches/:id\status échappaient à la règle des rôles)
app.use((req, res, next) => {
  if (/\/\/|\\|%5c/i.test(req.path)) {
    return res.status(400).json({ success: false, message: 'Chemin invalide (« // », « \\ » ou « %5C »)' });
  }
  next();
});

// Health check de la gateway : Consul répond-il, et combien d'instances saines par service ?
app.get('/health', async (req, res) => {
  const timestamp = new Date().toISOString();
  try {
    const services = {};
    for (const name of new Set(ROUTES.map((r) => r.service))) {
      services[name] = (await healthyInstances(name)).length;
    }
    res.json({ service: 'api-gateway', status: 'UP', consul: 'UP', services, timestamp });
  } catch (err) {
    res.status(503).json({ service: 'api-gateway', status: 'DOWN', consul: 'DOWN', message: err.message, timestamp });
  }
});

// Interface unique de WinL9it (HTML, CSS, JS sans framework) : fichiers statiques du dossier public/
app.use(express.static(path.join(__dirname, '..', 'public')));

// Un seul proxy : sa cible n'est pas fixe, elle est choisie à chaque requête (req.target, plus bas)
const proxy = createProxyMiddleware({
  router: (req) => req.target,
  changeOrigin: true,
  proxyTimeout: 10000, // un service qui ne répond pas en 10 s → 502
  logLevel: 'silent', // pas de lignes [HPM] : le middleware logger écrit déjà une ligne par requête
  // Le token ne quitte pas la gateway : le service reçoit l'identité vérifiée (X-User-Id / X-User-Role)
  onProxyReq: (proxyReq) => proxyReq.removeHeader('authorization'),
  // Instance choisie mais injoignable (tuée brutalement, plantée…) : 502 Bad Gateway
  onError: (err, req, res) => {
    req.proxyError = err.code || err.message; // affiché au bout de la ligne de journal
    if (res.headersSent) return res.end();
    res.status(502).json({ success: false, message: `Le service ne répond pas (${req.proxyError})` });
  },
});

// Trouve une instance saine du service dans Consul : son adresse va dans req.target pour le proxy
function discover(service) {
  return async (req, res, next) => {
    let instance;
    try {
      instance = await pickInstance(service);
    } catch (err) {
      return res.status(503).json({ success: false, message: `Consul injoignable (${err.message})` });
    }
    if (!instance) {
      return res.status(503).json({ success: false, message: `Aucune instance saine de ${service}` });
    }
    req.instance = `${instance.address}:${instance.port}`;
    req.target = `http://${req.instance}`;
    next();
  };
}

// Sécurité, sur les routes connues seulement (une route inconnue reste un 404) :
// selon l'accès de chaque route (public, lecture publique, ou token obligatoire)
for (const { prefix, access } of ROUTES) {
  app.use(prefix, authenticate(access));
}

// Correspondances : créer à la main (POST, POST /auto), modifier (PUT, qui peut aussi changer le statut),
// changer le statut ou supprimer → réservé aux modérateurs et administrateurs
// (les propositions normales sont créées par le Matching Service lui-même, à chaque annonce reçue par RabbitMQ)
const moderation = requireRole('MODERATOR', 'ADMIN');
app.post(['/api/matches', '/api/matches/auto'], moderation);
app.put('/api/matches/:id', moderation);
app.patch('/api/matches/:id/status', moderation);
app.delete('/api/matches/:id', moderation);
// Demandes de restitution : décider (approuver, refuser, objet remis) → modérateurs et administrateurs
app.patch('/api/verifications/:id/status', moderation);

// Pour chaque route : trouver une instance saine dans Consul, puis transmettre la requête
for (const { prefix, service } of ROUTES) {
  app.use(prefix, discover(service), proxy);
}

// Documentation Swagger de chaque service (GET public) : /docs/<nom>/… → /api-docs/… du service
const docsProxy = createProxyMiddleware({
  router: (req) => req.target,
  changeOrigin: true,
  logLevel: 'silent',
  pathRewrite: (url) => url.replace(/^\/docs\/[^/]+/, '/api-docs'),
  onError: (err, req, res) => res.status(502).json({ success: false, message: `Le service ne répond pas (${err.code || err.message})` }),
});
for (const { name, service } of DOCS) {
  // Sans « / » final, les fichiers de la page (./swagger-ui.css…) seraient cherchés au mauvais endroit
  app.get(`/docs/${name}`, (req, res, next) => (req.path.endsWith('/') ? next() : res.redirect(`/docs/${name}/`)));
  app.get([`/docs/${name}/`, `/docs/${name}/*`], discover(service), docsProxy);
}
app.get(['/api-docs', '/api-docs/*'], (req, res) => res.redirect('/docs/matches/')); // ancienne adresse (Matching Service)

app.use((req, res) => res.status(404).json({ success: false, message: `Route introuvable : ${req.originalUrl}` }));

// Erreur inattendue : réponse JSON, la gateway continue de tourner
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ success: false, message: 'Erreur interne de la gateway' });
});

module.exports = app;
