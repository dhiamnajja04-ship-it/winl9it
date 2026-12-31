const mongoose = require('mongoose');
const User = require('../models/User');
const Role = require('../models/Role');
const { passwordError } = require('../utils/password');
const { levelOf } = require('../utils/roles');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const notFound = (res) => res.status(404).json({ success: false, message: 'Utilisateur introuvable' });

/** Utilisateur + niveau de son rôle (USER, MODERATOR ou ADMIN) */
const withLevel = async (user) => ({ ...user.toJSON(), level: await levelOf(user.role) });

/** Le rôle demandé doit exister ; renvoie son nom en majuscules, ou null */
async function existingRole(name) {
  if (typeof name !== 'string') return null;
  const role = await Role.findOne({ name: name.trim().toUpperCase() });
  return role ? role.name : null;
}

// ─── Mon profil (tout utilisateur connecté) ────────────────────────────────────────

/** GET /api/users/me */
exports.getMe = async (req, res, next) => {
  try {
    // Un token de test (sub = « USER-001 ») ne correspond à aucun compte : 404
    const user = mongoose.isValidObjectId(req.user.id) ? await User.findById(req.user.id) : null;
    if (!user) return notFound(res);
    res.json({ success: true, data: await withLevel(user) });
  } catch (err) {
    next(err);
  }
};

/** PUT /api/users/me — nom, ou mot de passe (avec l'actuel). L'email et le rôle : seulement par un ADMIN */
exports.updateMe = async (req, res, next) => {
  try {
    const { name, password, currentPassword } = req.body || {};
    const user = mongoose.isValidObjectId(req.user.id) ? await User.findById(req.user.id).select('+password') : null;
    if (!user) return notFound(res);

    if (name !== undefined) user.name = name;
    if (password !== undefined) {
      if (typeof currentPassword !== 'string' || !(await user.checkPassword(currentPassword))) {
        return res.status(400).json({ success: false, message: 'Mot de passe actuel incorrect' });
      }
      const error = passwordError(password);
      if (error) return res.status(400).json({ success: false, message: error });
      user.password = password; // haché par le modèle au moment du save()
    }
    await user.save();
    res.json({ success: true, message: 'Profil modifié', data: await withLevel(user) });
  } catch (err) {
    next(err);
  }
};

// ─── Gestion des utilisateurs (ADMIN) ─────────────────────────────────────────────

/** GET /api/users — recherche q (nom, email), filtres role et active, pagination */
exports.getUsers = async (req, res, next) => {
  try {
    const { q, role, active } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const filter = {};
    if (q) {
      const rx = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$or = [{ name: rx }, { email: rx }];
    }
    if (role) filter.role = role.trim().toUpperCase();
    if (active === 'true' || active === 'false') filter.active = active === 'true';

    const [total, users] = await Promise.all([
      User.countDocuments(filter),
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    ]);
    res.json({ success: true, total, page, pages: Math.ceil(total / limit), data: users });
  } catch (err) {
    next(err);
  }
};

/** POST /api/users — un ADMIN crée un compte avec le rôle de son choix */
exports.createUser = async (req, res, next) => {
  try {
    const { name, email, password, role = 'USER' } = req.body || {};
    const roleName = await existingRole(role);
    if (!roleName) return res.status(400).json({ success: false, message: `Rôle inconnu : ${role}` });
    const error = passwordError(password);
    if (error) return res.status(400).json({ success: false, message: error });

    const user = await User.create({ name, email, password, role: roleName });
    res.status(201).json({ success: true, message: 'Utilisateur créé', data: await withLevel(user) });
  } catch (err) {
    next(err);
  }
};

/** GET /api/users/:id */
exports.getUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return notFound(res);
    res.json({ success: true, data: await withLevel(user) });
  } catch (err) {
    next(err);
  }
};

/** PUT /api/users/:id — name, email, role, active, password */
exports.updateUser = async (req, res, next) => {
  try {
    const { name, email, role, active, password } = req.body || {};
    const user = await User.findById(req.params.id);
    if (!user) return notFound(res);

    // Un ADMIN ne peut ni changer son propre rôle ni se désactiver : il ne doit pas perdre ses droits par erreur
    const self = String(user._id) === req.user.id;
    if (role !== undefined) {
      const roleName = await existingRole(role);
      if (!roleName) return res.status(400).json({ success: false, message: `Rôle inconnu : ${role}` });
      if (self && roleName !== user.role) {
        return res.status(409).json({ success: false, message: 'Vous ne pouvez pas changer votre propre rôle' });
      }
      user.role = roleName;
    }
    if (active !== undefined) {
      if (typeof active !== 'boolean') return res.status(400).json({ success: false, message: 'active doit valoir true ou false' });
      if (self && !active) return res.status(409).json({ success: false, message: 'Vous ne pouvez pas désactiver votre propre compte' });
      user.active = active;
    }
    if (password !== undefined) {
      const error = passwordError(password);
      if (error) return res.status(400).json({ success: false, message: error });
      user.password = password;
    }
    if (name !== undefined) user.name = name;
    if (email !== undefined) user.email = email;

    await user.save();
    res.json({ success: true, message: 'Utilisateur modifié', data: await withLevel(user) });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/users/:id */
exports.deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return notFound(res);
    // On compare l'id du compte trouvé (toujours en minuscules), pas le texte de l'URL :
    // MongoDB lit « 6B36… » et « 6b36… » comme le même id, un ADMIN ne doit pas se supprimer ainsi
    if (String(user._id) === req.user.id) {
      return res.status(409).json({ success: false, message: 'Vous ne pouvez pas supprimer votre propre compte' });
    }
    await user.deleteOne();
    res.json({ success: true, message: 'Utilisateur supprimé', data: user });
  } catch (err) {
    next(err);
  }
};
