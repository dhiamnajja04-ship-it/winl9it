const mongoose = require('mongoose');

/**
 * Entité 2 — VerificationStatus : l'historique des statuts d'une demande (une ligne par changement).
 * Qui a fait quoi, quand, et pourquoi : la décision d'un modérateur reste traçable.
 */
const statusSchema = new mongoose.Schema(
  {
    requestId: { type: mongoose.Schema.Types.ObjectId, ref: 'VerificationRequest', required: true },
    from: { type: String, default: null }, // null : création de la demande
    to: { type: String, required: true },
    by: { type: String, required: true }, // utilisateur (X-User-Id)
    role: { type: String, default: null },
    comment: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, toJSON: { versionKey: false } }
);

statusSchema.index({ requestId: 1, createdAt: 1 });

module.exports = mongoose.model('VerificationStatus', statusSchema);
