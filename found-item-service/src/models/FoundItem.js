const mongoose = require('mongoose');
const { STATUSES } = require('../utils/workflow');

/**
 * Entité 1 — FoundItem : une annonce d'objet retrouvé.
 * secretDetail : un détail que seul le vrai propriétaire connaît (gravure, fond d'écran, contenu…). Il sert à vérifier
 * qu'une demande de restitution vient bien du propriétaire : JAMAIS visible publiquement (select: false),
 * seulement par l'auteur de l'annonce, un MODERATOR ou un ADMIN.
 * Les photos sont dans une autre entité (FoundItemMedia) : la liste des annonces reste légère.
 */
const CATEGORIES = ['Accessoires', 'Clés', 'Électronique', 'Documents', 'Vêtements', 'Portefeuille', 'Autre'];

const foundItemSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Le titre est obligatoire'],
      trim: true,
      minlength: [3, 'Titre : 3 caractères minimum'],
      maxlength: [100, 'Titre : 100 caractères maximum'],
    },
    description: {
      type: String,
      required: [true, 'La description est obligatoire'],
      trim: true,
      minlength: [10, 'Description : 10 caractères minimum'],
      maxlength: [2000, 'Description : 2000 caractères maximum'],
    },
    // Mêmes catégories que le Matching Service (il compare les objets d'une même catégorie)
    category: {
      type: String,
      required: [true, 'La catégorie est obligatoire'],
      enum: { values: CATEGORIES, message: `Catégorie invalide : {VALUE} (attendu : ${CATEGORIES.join(', ')})` },
    },
    // Lieu de la découverte (GPS) : sert au calcul de distance du matching
    location: {
      lat: { type: Number, required: [true, 'location.lat est obligatoire'], min: [-90, 'lat entre -90 et 90'], max: [90, 'lat entre -90 et 90'] },
      lng: { type: Number, required: [true, 'location.lng est obligatoire'], min: [-180, 'lng entre -180 et 180'], max: [180, 'lng entre -180 et 180'] },
    },
    place: { type: String, trim: true, maxlength: [100, 'Lieu : 100 caractères maximum'] }, // ex. « Gare de Tunis »
    date: {
      type: Date,
      required: [true, 'La date de la découverte est obligatoire'],
      validate: { validator: (v) => v <= new Date(), message: 'La date ne peut pas être dans le futur' },
    },
    secretDetail: {
      type: String,
      required: [true, 'Le détail secret est obligatoire'],
      trim: true,
      minlength: [3, 'Détail secret : 3 caractères minimum'],
      maxlength: [200, 'Détail secret : 200 caractères maximum'],
      select: false, // absent des recherches : il faut le demander avec .select('+secretDetail')
    },
    status: { type: String, enum: STATUSES, default: 'OUVERTE' },
    userId: { type: String, required: true, trim: true }, // auteur = X-User-Id (jamais le corps de la requête)
    closedAt: { type: Date, default: null },
    closedReason: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true, toJSON: { versionKey: false } }
);

foundItemSchema.index({ status: 1, category: 1, createdAt: -1 });
foundItemSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('FoundItem', foundItemSchema);
