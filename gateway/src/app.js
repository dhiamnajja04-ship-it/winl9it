const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const routes = require('./routes');
const { healthyInstances, pickInstance } = require('./config/consul');

const app = express();

// ⚠️ Pas de express.json() avant le proxy : la gateway ne lit pas le corps des requêtes,
// elle le transmet tel quel. S'il était déjà lu, le proxy n'aurait plus rien à envoyer
// et les POST / PUT resteraient bloqués.

// Health check de la gateway : Consul répond-il, et combien d'instances saines par service ?
app.get('/health', async (req, res) => {
  const timestamp = new Date().toISOString();
  try {
    const services = {};
    for (const name of new Set(routes.map((r) => r.service))) {
      services[name] = (await healthyInstances(name)).length;
    }
    res.json({ service: 'api-gateway', status: 'UP', consul: 'UP', services, timestamp });
  } catch (err) {
    res.status(503).json({ service: 'api-gateway', status: 'DOWN', consul: 'DOWN', message: err.message, timestamp });
  }
});

// Un seul proxy : sa cible n'est pas fixe, elle est choisie à chaque requête (req.target, plus bas)
const proxy = createProxyMiddleware({
  router: (req) => req.target,
  changeOrigin: true,
  proxyTimeout: 10000, // un service qui ne répond pas en 10 s → 502
  logLevel: 'warn',
  // Instance choisie mais injoignable (tuée brutalement, plantée…) : 502 Bad Gateway
  onError: (err, req, res) => {
    console.error(`❌ ${req.method} ${req.originalUrl} → ${req.target} : ${err.code || err.message}`);
    if (res.headersSent) return res.end();
    res.status(502).json({ success: false, message: `Le service ne répond pas (${err.code || err.message})` });
  },
});

// Pour chaque route : trouver une instance saine dans Consul, puis transmettre la requête
for (const { prefix, service } of routes) {
  app.use(
    prefix,
    async (req, res, next) => {
      let instance;
      try {
        instance = await pickInstance(service);
      } catch (err) {
        return res.status(503).json({ success: false, message: `Consul injoignable (${err.message})` });
      }
      if (!instance) {
        return res.status(503).json({ success: false, message: `Aucune instance saine de ${service}` });
      }
      req.target = `http://${instance.address}:${instance.port}`;
      next();
    },
    proxy
  );
}

app.use((req, res) => res.status(404).json({ success: false, message: `Route introuvable : ${req.originalUrl}` }));

// Erreur inattendue : réponse JSON, la gateway continue de tourner
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ success: false, message: 'Erreur interne de la gateway' });
});

module.exports = app;
