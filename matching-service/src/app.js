const os = require('os');
const path = require('path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./docs/swagger.json');

const matchRoutes = require('./routes/match.routes');
const feedbackRoutes = require('./routes/feedback.routes');
const postRoutes = require('./routes/post.routes');
const errorHandler = require('./middlewares/errorHandler');
const gatewayIdentity = require('./middlewares/gatewayIdentity');
const rabbitmq = require('./config/rabbitmq');
const outbox = require('./messaging/outbox');
const semantic = require('./utils/semantic');

const app = express();

app.use(cors());
app.use(express.json());

// Paramètres d'URL : du texte uniquement. Un objet comme ?status[$ne]=… deviendrait un opérateur MongoDB
// dans les filtres (injection) : refusé ici, une seule fois pour toutes les routes
app.use((req, res, next) => {
  const bad = Object.keys(req.query).find((key) => typeof req.query[key] !== 'string');
  if (bad) return res.status(400).json({ success: false, message: `Paramètre invalide : ${bad} (texte attendu)` });
  next();
});

app.use(gatewayIdentity); // X-User-Id (gateway) remplace userId / authorId envoyés par le client

// Nom de l'instance qui a répondu : permet de vérifier que la gateway répartit les requêtes
app.use((req, res, next) => {
  res.set('X-Instance', os.hostname());
  next();
});

// Interface web : ajout / recherche par id / modification / suppression
app.use(express.static(path.join(__dirname, '..', 'public')));

// Health check appelé par Consul et Docker : 200 si MongoDB répond, 503 sinon
app.get('/health', async (req, res) => {
  const up = mongoose.connection.readyState === 1;
  res.status(up ? 200 : 503).json({
    service: 'matching-service',
    status: up ? 'UP' : 'DOWN',
    rabbitmq: rabbitmq.status(), // information seulement : le code (200 / 503) ne dépend que de MongoDB
    messagesEnAttente: up ? await outbox.pendingCount().catch(() => null) : null, // boîte d'envoi (match.created)
    ia: semantic.state(), // éteinte, chargement, prête ou indisponible (information seulement)
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/matches', matchRoutes);
app.use('/api/feedbacks', feedbackRoutes);
app.use('/api/posts', postRoutes);

// Documentation Swagger / OpenAPI (slide 8)
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerDocument, {
    customSiteTitle: 'WinL9it — Matching Service API',
    customfavIcon: '/logo.svg',
    customCss: `
      .swagger-ui .topbar { background: linear-gradient(135deg, #0b3a7e, #0a2c5f); padding: 8px 0; }
      .swagger-ui .topbar .link { content: url('/logo-full.svg'); height: 44px; background: #fff; padding: 4px 10px; border-radius: 10px; }
      .swagger-ui .topbar .download-url-wrapper { display: none; }
      .swagger-ui .info .title { color: #0b3a7e; }
    `,
  })
);

app.use((req, res) => res.status(404).json({ success: false, message: `Route introuvable : ${req.originalUrl}` }));
app.use(errorHandler);

module.exports = app;
