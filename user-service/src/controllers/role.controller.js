const Role = require('../models/Role');
const User = require('../models/User');

const notFound = (res) => res.status(404).json({ success: false, message: 'Rôle introuvable' });
const conflict = (res, message) => res.status(409).json({ success: false, message });

/** Rôle + nombre d'utilisateurs qui l'ont */
const withUsers = async (role) => ({ ...role.toJSON(), users: await User.countDocuments({ role: role.name }) });

/** GET /api/roles */
exports.getRoles = async (req, res, next) => {
  try {
    const roles = await Role.find().sort({ system: -1, name: 1 });
    res.json({ success: true, total: roles.length, data: await Promise.all(roles.map(withUsers)) });
  } catch (err) {
    next(err);
  }
};

/** GET /api/roles/:id */
exports.getRole = async (req, res, next) => {
  try {
    const role = await Role.findById(req.params.id);
    if (!role) return notFound(res);
    res.json({ success: true, data: await withUsers(role) });
  } catch (err) {
    next(err);
  }
};

/** POST /api/roles — { name, description, level } (ADMIN) */
exports.createRole = async (req, res, next) => {
  try {
    const { name, description, level } = req.body || {};
    const role = await Role.create({ name, description, level, system: false });
    res.status(201).json({ success: true, message: 'Rôle créé', data: await withUsers(role) });
  } catch (err) {
    next(err);
  }
};

/** PUT /api/roles/:id — rôle système : seule la description change ; rôle utilisé : pas de changement de nom */
exports.updateRole = async (req, res, next) => {
  try {
    const { name, description, level } = req.body || {};
    const role = await Role.findById(req.params.id);
    if (!role) return notFound(res);

    const newName = name === undefined ? role.name : String(name).trim().toUpperCase();
    if (role.system && (newName !== role.name || (level !== undefined && level !== role.level))) {
      return conflict(res, `${role.name} est un rôle système : seule sa description peut changer`);
    }
    if (newName !== role.name && (await User.exists({ role: role.name }))) {
      return conflict(res, `Le rôle ${role.name} est utilisé : impossible de le renommer`);
    }

    role.name = newName;
    if (description !== undefined) role.description = description;
    if (level !== undefined) role.level = level; // pris en compte à la prochaine connexion des utilisateurs
    await role.save();
    res.json({ success: true, message: 'Rôle modifié', data: await withUsers(role) });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/roles/:id — ni rôle système, ni rôle encore utilisé */
exports.deleteRole = async (req, res, next) => {
  try {
    const role = await Role.findById(req.params.id);
    if (!role) return notFound(res);
    if (role.system) return conflict(res, `${role.name} est un rôle système : il ne peut pas être supprimé`);
    const users = await User.countDocuments({ role: role.name });
    if (users) return conflict(res, `Le rôle ${role.name} est attribué à ${users} utilisateur(s) : changez d'abord leur rôle`);

    await role.deleteOne();
    res.json({ success: true, message: 'Rôle supprimé', data: role });
  } catch (err) {
    next(err);
  }
};
