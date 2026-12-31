const mongoose = require('mongoose');

/**
 * Entité 4 — Presence : la dernière fois que chaque utilisateur a utilisé le site (une ligne par utilisateur).
 * L'interface envoie « je suis là » toutes les 15 s ; sans nouvelle depuis 45 s, la personne n'est plus « en ligne ».
 * Visible seulement par l'autre personne d'une conversation.
 */
const presenceSchema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true },
  lastSeenAt: { type: Date, required: true },
});

module.exports = mongoose.model('Presence', presenceSchema);
