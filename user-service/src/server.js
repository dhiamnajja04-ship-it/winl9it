require('dotenv').config();

// Sans secret (ou avec un secret trop court), les tokens signés ici seraient refusés par la gateway
// (ou faciles à deviner) : le service refuse de démarrer
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('❌ JWT_SECRET manquant ou trop court (32 caractères minimum, le même que gateway/.env)');
  process.exit(1);
}

const mongoose = require('mongoose');
const app = require('./app');
const connectDB = require('./config/db');
const { register, deregister } = require('./config/consul');
const { ensureSystemRoles } = require('./utils/roles');

const PORT = Number(process.env.PORT || 3001);

connectDB()
  .then(async () => {
    await ensureSystemRoles(); // les rôles USER, MODERATOR et ADMIN existent toujours

    // 0.0.0.0 : indispensable pour être joignable depuis les autres conteneurs
    const server = app.listen(PORT, '0.0.0.0', async () => {
      console.log(`🚀 User Service démarré sur http://localhost:${PORT}`);
      console.log(`📘 Swagger : http://localhost:${PORT}/api-docs`);
      await register(PORT);
    });

    // Arrêt propre (Ctrl+C ou docker compose down)
    let stopping = false;
    const shutdown = async () => {
      if (stopping) return;
      stopping = true;
      setTimeout(() => process.exit(1), 5000).unref(); // sécurité si l'arrêt se bloque
      await deregister();
      server.close();
      await mongoose.disconnect();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  })
  .catch((err) => {
    console.error('❌ Connexion MongoDB impossible :', err.message);
    process.exit(1);
  });
