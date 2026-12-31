const mongoose = require('mongoose');

/**
 * Entité 3 — ReturnMessage : un message entre le propriétaire et la personne qui a trouvé l'objet,
 * pour organiser la remise. La conversation est celle d'UNE demande (requestId).
 * Le texte est gardé tel quel : c'est l'interface qui l'échappe (du HTML s'affiche comme du texte).
 */
const messageSchema = new mongoose.Schema(
  {
    requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'VerificationRequest', required: true },
    authorId: { type: String, required: true }, // = X-User-Id
    text: {
      type: String,
      required: [true, 'Le message est vide'],
      trim: true,
      maxlength: [500, 'Message : 500 caractères maximum'],
    },
    readAt: { type: Date, default: null }, // null = pas encore lu par l'autre personne
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

messageSchema.index({ requestId: 1, createdAt: 1 });

module.exports = mongoose.model('ReturnMessage', messageSchema);
