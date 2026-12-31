const mongoose = require('mongoose');
const { STATUSES, ACTIVE } = require('../utils/workflow');

/**
 * Entité 1 — VerificationRequest : un utilisateur demande la restitution d'un objet retrouvé,
 * pour une correspondance du Matching Service, avec une preuve (description, détail secret, facture…).
 * matchId, lostItemId et foundItemId sont des ids d'autres services : on ne lit jamais leurs bases.
 */
const requestSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, trim: true },
    lostItemId: { type: String, required: true, trim: true },
    foundItemId: { type: String, required: true, trim: true },
    requesterId: { type: String, required: true, trim: true }, // = X-User-Id, auteur de l'objet perdu
    proof: {
      type: String,
      required: [true, 'La preuve est obligatoire'],
      trim: true,
      minlength: [10, 'Preuve : 10 caractères minimum'],
      maxlength: [1000, 'Preuve : 1000 caractères maximum'],
    },
    status: { type: String, enum: STATUSES, default: 'EN_ATTENTE' },
    decidedBy: { type: String, default: null }, // modérateur ou administrateur qui a décidé
    decisionComment: { type: String, trim: true, maxlength: 500, default: null },
    decidedAt: { type: Date, default: null },
    returnedAt: { type: Date, default: null }, // objet remis au propriétaire
    // Remise de l'objet (champs facultatifs : absents sur les anciennes demandes)
    finderId: { type: String, default: null }, // auteur de l'annonce retrouvée (Found Item Service)
    returnPlace: { type: String, trim: true, maxlength: 100, default: null }, // lieu du rendez-vous
    returnAt: { type: Date, default: null }, // date et heure du rendez-vous
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

// Une seule demande ACTIVE par correspondance, garantie par MongoDB lui-même (même si deux demandes arrivent
// au même instant) : index unique « partiel », qui ne compte que les demandes EN_ATTENTE ou APPROUVÉE
requestSchema.index({ matchId: 1 }, { unique: true, partialFilterExpression: { status: { $in: ACTIVE } } });
requestSchema.index({ requesterId: 1, createdAt: -1 });
requestSchema.index({ finderId: 1, status: 1 }); // conversations de la personne qui a trouvé l'objet

module.exports = mongoose.model('VerificationRequest', requestSchema);
