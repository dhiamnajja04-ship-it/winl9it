const mongoose = require('mongoose');

/**
 * Copie minimale d'un objet perdu ou retrouvé, reçue par RabbitMQ (Lost Item / Found Item Service).
 * Elle sert seulement à calculer les correspondances : l'objet complet reste la propriété
 * du service qui l'a publié (on ne lit jamais sa base).
 */
const itemSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['LOST', 'FOUND'], required: true }, // perdu ou retrouvé
    itemId: { type: String, required: true, trim: true }, // id dans le service d'origine
    category: { type: String, required: true },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    location: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
    },
    date: { type: Date, required: true },
    userId: { type: String, required: true, trim: true }, // auteur de l'annonce
  },
  { timestamps: true }
);

// Un même objet n'est copié qu'une fois : un message reçu deux fois met à jour la même copie
itemSchema.index({ type: 1, itemId: 1 }, { unique: true });
// Recherche des objets à comparer : l'autre type, même catégorie
itemSchema.index({ type: 1, category: 1 });

module.exports = mongoose.model('Item', itemSchema);
