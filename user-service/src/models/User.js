const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

/**
 * Entité 1 — User
 * Le mot de passe n'est jamais stocké en clair : seulement son hash bcrypt, jamais renvoyé
 * (select: false → absent des recherches ; toJSON → retiré des réponses).
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Le nom est obligatoire'],
      trim: true,
      minlength: [2, 'Nom : 2 caractères minimum'],
      maxlength: [60, 'Nom : 60 caractères maximum'],
    },
    email: {
      type: String,
      required: [true, "L'email est obligatoire"],
      unique: true,
      trim: true,
      lowercase: true, // Adem@Test.tn et adem@test.tn sont le même compte
      maxlength: [120, 'Email : 120 caractères maximum'],
      match: [EMAIL, 'Email invalide'],
    },
    password: { type: String, required: [true, 'Le mot de passe est obligatoire'], select: false },
    role: { type: String, default: 'USER', trim: true, uppercase: true }, // nom d'un Role
    active: { type: Boolean, default: true }, // compte désactivé → connexion refusée (403)
    lastLoginAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => {
        delete ret.password;
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Hash juste avant l'enregistrement, seulement si le mot de passe a changé.
// ⚠️ Toujours modifier un mot de passe avec user.save() (un updateOne ne passerait pas ici).
userSchema.pre('save', async function () {
  if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 10);
});

/** Compare un mot de passe en clair avec le hash enregistré */
userSchema.methods.checkPassword = function (plain) {
  return bcrypt.compare(plain, this.password);
};

module.exports = mongoose.model('User', userSchema);
