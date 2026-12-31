const mongoose = require('mongoose');

/**
 * Entité 2 — Role
 * Un rôle a un nom et un NIVEAU de droits : USER, MODERATOR ou ADMIN. La gateway ne connaît que ces trois
 * niveaux : c'est le niveau du rôle qui va dans le token. Exemple : un rôle « SUPPORT » de niveau MODERATOR.
 * USER, MODERATOR et ADMIN sont des rôles « système », créés au démarrage : ni supprimés, ni renommés.
 */
const LEVELS = ['USER', 'MODERATOR', 'ADMIN'];

const roleSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Le nom du rôle est obligatoire'],
      unique: true,
      trim: true,
      uppercase: true,
      match: [/^[A-Z][A-Z0-9_]{2,29}$/, 'Nom de rôle invalide : 3 à 30 caractères (majuscules, chiffres, _)'],
    },
    description: { type: String, trim: true, maxlength: [200, 'Description : 200 caractères maximum'] },
    level: {
      type: String,
      required: [true, 'Le niveau est obligatoire (USER, MODERATOR ou ADMIN)'],
      enum: { values: LEVELS, message: 'Niveau invalide : {VALUE} (USER, MODERATOR ou ADMIN)' },
    },
    system: { type: Boolean, default: false },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

module.exports = mongoose.model('Role', roleSchema);
