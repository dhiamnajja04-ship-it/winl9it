const mongoose = require('mongoose');

/**
 * Entité 2 — FoundItemMedia : une photo d'une annonce (JPEG ou PNG, 2 Mo maximum).
 * Le contenu est gardé dans MongoDB (champ data) : pas de dossier à sauvegarder à part.
 * data n'est jamais lu dans les listes (select: false) : seulement pour afficher l'image.
 */
const foundItemMediaSchema = new mongoose.Schema(
  {
    itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'FoundItem', required: true },
    mimeType: { type: String, enum: ['image/jpeg', 'image/png'], required: true }, // type RÉEL, lu dans le fichier
    size: { type: Number, required: true },
    originalName: { type: String, trim: true, maxlength: 100 },
    data: { type: Buffer, required: true, select: false },
    userId: { type: String, required: true }, // qui a ajouté la photo
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

foundItemMediaSchema.index({ itemId: 1, createdAt: 1 });

module.exports = mongoose.model('FoundItemMedia', foundItemMediaSchema);
