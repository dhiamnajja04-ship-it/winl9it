const mongoose = require('mongoose');

/**
 * Boîte d'envoi (« outbox ») : un message RabbitMQ est d'abord ENREGISTRÉ ici, puis envoyé.
 * Si RabbitMQ est éteint, il attend (sentAt = null) et part dès que RabbitMQ revient : il n'est jamais perdu.
 */
const outboxSchema = new mongoose.Schema(
  {
    routingKey: { type: String, required: true }, // ex. verification.approved
    payload: { type: mongoose.Schema.Types.Mixed, required: true }, // contenu du message (JSON)
    sentAt: { type: Date, default: null }, // null = pas encore envoyé
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

// Recherche des messages en attente, du plus ancien au plus récent
outboxSchema.index({ sentAt: 1, createdAt: 1 });

module.exports = mongoose.model('OutboxMessage', outboxSchema);
