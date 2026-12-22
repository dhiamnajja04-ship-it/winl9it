require('dotenv').config();
const app = require('./app');
const routes = require('./routes');

const PORT = Number(process.env.PORT || 3000);

// 0.0.0.0 : indispensable pour être joignable depuis l'extérieur du conteneur
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚪 API Gateway démarrée sur http://localhost:${PORT}`);
  console.log(`🧭 Consul : ${process.env.CONSUL_HOST || '127.0.0.1'}:${process.env.CONSUL_PORT || 8500}`);
  routes.forEach((r) => console.log(`   ${r.prefix.padEnd(18)} → ${r.service}`));
});

// Arrêt propre (Ctrl+C ou docker compose down) : on termine les requêtes en cours, 3 s au maximum
const shutdown = () => {
  setTimeout(() => process.exit(0), 3000).unref();
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
