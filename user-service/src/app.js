const os = require('os');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./docs/swagger.json');

const authRoutes = require('./routes/auth.routes');
const userRoutes = require('./routes/user.routes');
const roleRoutes = require('./routes/role.routes');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

app.use(cors());
app.use(express.json());

// Paramètres d'URL : du texte uniquement. Un objet comme ?role[$ne]=… deviendrait un opérateur MongoDB
// dans les filtres (injection) : refusé ici, une seule fois pour toutes les routes
app.use((req, res, next) => {
  const bad = Object.keys(req.query).find((key) => typeof req.query[key] !== 'string');
  if (bad) return res.status(400).json({ success: false, message: `Paramètre invalide : ${bad} (texte attendu)` });
  next();
});

// Nom de l'instance qui a répondu : permet de vérifier que la gateway répartit les requêtes
app.use((req, res, next) => {
  res.set('X-Instance', os.hostname());
  next();
});

// Health check appelé par Consul : 200 si MongoDB répond, 503 sinon
app.get('/health', (req, res) => {
  const up = mongoose.connection.readyState === 1;
  res.status(up ? 200 : 503).json({
    service: 'user-service',
    status: up ? 'UP' : 'DOWN',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/roles', roleRoutes);

// Documentation Swagger / OpenAPI
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerDocument, {
    customSiteTitle: 'WinL9it — User Service API',
    customCss: `
      .swagger-ui .topbar { background: linear-gradient(135deg, #0b3a7e, #0a2c5f); }
      .swagger-ui .topbar .download-url-wrapper { display: none; }
      .swagger-ui .info .title { color: #0b3a7e; }
    `,
  })
);

app.use((req, res) => res.status(404).json({ success: false, message: `Route introuvable : ${req.originalUrl}` }));
app.use(errorHandler);

module.exports = app;
