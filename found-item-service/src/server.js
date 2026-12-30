require('dotenv').config();
const mongoose = require('mongoose');
const app = require('./app');
const connectDB = require('./config/db');
const { register, deregister } = require('./config/consul');
const rabbitmq = require('./config/rabbitmq');
const outbox = require('./messaging/outbox');
const { QUEUE, ROUTING_KEYS, handleEvent } = require('./messaging/events');

const PORT = Number(process.env.PORT || 3003);

connectDB()
  .then(() => {
    // 0.0.0.0 : indispensable pour être joignable depuis les autres conteneurs
    const server = app.listen(PORT, '0.0.0.0', async () => {
      console.log(`🚀 Found Item Service démarré sur http://localhost:${PORT}`);
      console.log(`📘 Swagger : http://localhost:${PORT}/api-docs`);
      await register(PORT);
      // RabbitMQ : le service démarre même s'il est éteint. À chaque connexion, la boîte d'envoi se vide.
      await rabbitmq.start({ queue: QUEUE, routingKeys: ROUTING_KEYS, handler: handleEvent, onConnect: outbox.flush });
      outbox.start();
    });

    // Arrêt propre (Ctrl+C ou docker compose down)
    let stopping = false;
    const shutdown = async () => {
      if (stopping) return;
      stopping = true;
      setTimeout(() => process.exit(1), 5000).unref(); // sécurité si l'arrêt se bloque
      await deregister();
      outbox.stop();
      await rabbitmq.stop(); // avant MongoDB : un message en cours de traitement retourne dans la file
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
