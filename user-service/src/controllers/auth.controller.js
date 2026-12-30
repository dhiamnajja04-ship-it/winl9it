const User = require('../models/User');
const { signToken, VALIDITY_S } = require('../utils/token');
const { passwordError } = require('../utils/password');
const { levelOf } = require('../utils/roles');

/** POST /api/auth/register — Inscription (publique) : crée toujours un USER */
exports.register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    const error = passwordError(password);
    if (error) return res.status(400).json({ success: false, message: error });

    // Un champ « role » envoyé par le client est ignoré : personne ne s'inscrit ADMIN
    const user = await User.create({ name, email, password, role: 'USER' });
    res.status(201).json({
      success: true,
      message: 'Inscription réussie',
      data: { token: signToken(user._id, 'USER'), expiresIn: VALIDITY_S, user: { ...user.toJSON(), level: 'USER' } },
    });
  } catch (err) {
    next(err);
  }
};

/** POST /api/auth/login — Connexion (publique) : renvoie un token valable 2 h */
exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    // Du texte seulement : un objet comme { "$ne": null } deviendrait un opérateur MongoDB (injection)
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ success: false, message: 'email et password sont obligatoires (texte)' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
    // Même message si l'email est inconnu ou si le mot de passe est faux : on ne dit pas quels comptes existent
    if (!user || !(await user.checkPassword(password))) {
      return res.status(401).json({ success: false, message: 'Email ou mot de passe incorrect' });
    }
    if (!user.active) {
      return res.status(403).json({ success: false, message: 'Compte désactivé : contactez un administrateur' });
    }

    const level = await levelOf(user.role);
    user.lastLoginAt = new Date();
    await user.save(); // le mot de passe n'a pas changé : il n'est pas haché une 2e fois
    res.json({
      success: true,
      message: 'Connexion réussie',
      data: { token: signToken(user._id, level), expiresIn: VALIDITY_S, user: { ...user.toJSON(), level } },
    });
  } catch (err) {
    next(err);
  }
};
