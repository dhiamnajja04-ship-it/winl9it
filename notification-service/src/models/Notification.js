const mongoose = require('mongoose');

/**
 * Entité — Notification : un message pour UN utilisateur, créé à partir d'un événement RabbitMQ
 * (correspondance trouvée, demande approuvée ou refusée, rendez-vous de remise). Pas d'e-mail : l'utilisateur les lit dans l'interface.
 *
 * key = l'événement d'origine (ex. « match.created:<id> ») : avec l'index unique { userId, key },
 * un message reçu deux fois ne crée jamais deux notifications.
 */
const TYPES = ['CORRESPONDANCE', 'DEMANDE_APPROUVÉE', 'DEMANDE_REFUSÉE', 'RENDEZ_VOUS'];

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, trim: true }, // destinataire
    type: { type: String, enum: TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    message: { type: String, required: true, trim: true, maxlength: 600 },
    // Liens vers les objets concernés (ids des autres services), pour que l'interface ouvre la bonne page
    link: {
      _id: false,
      matchId: { type: String, default: null },
      requestId: { type: String, default: null },
      lostItemId: { type: String, default: null },
      foundItemId: { type: String, default: null },
    },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    key: { type: String, required: true }, // événement d'origine
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

notificationSchema.index({ userId: 1, key: 1 }, { unique: true });
notificationSchema.index({ userId: 1, read: 1, createdAt: -1 });

module.exports = mongoose.model('Notification', notificationSchema);
