require('dotenv').config();

// Sans secret (ou avec un secret trop court, facile à deviner), la gateway refuse de démarrer
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('❌ JWT_SECRET manquant ou trop court (32 caractères minimum) : voir .env.example');
  process.exit(1);
}

const app = require('./app');
const { ROUTES } = require('./routes');
const { max, windowS, loginMax, loginWindowS } = require('./middlewares/rateLimit');

const PORT = Number(process.env.PORT || 3000);

// 0.0.0.0 : indispensable pour être joignable depuis l'extérieur du conteneur
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚪 API Gateway démarrée sur http://localhost:${PORT}`);
  console.log(`🧭 Consul : ${process.env.CONSUL_HOST || '127.0.0.1'}:${process.env.CONSUL_PORT || 8500}`);
  ROUTES.forEach((r) => console.log(`   ${r.prefix.padEnd(18)} → ${r.service.padEnd(22)} ${r.access}`));
  console.log(`🖥️  Interface : http://localhost:${PORT} (dossier public/) · documentation : /docs/<service>/`);
  console.log(`🔒 JWT : public = sans token · read = lecture publique · private = token obligatoire · limite ${max} requêtes / ${windowS} s par IP`);
  console.log(`🔑 Connexion : ${loginMax} connexions ratées / ${loginWindowS} s par IP, puis 429`);
});

// Arrêt propre (Ctrl+C ou docker compose down) : on termine les requêtes en cours, 3 s au maximum
const shutdown = () => {
  setTimeout(() => process.exit(0), 3000).unref();
  server.close(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
