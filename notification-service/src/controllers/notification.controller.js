const Notification = require('../models/Notification');

/**
 * Chacun ne voit QUE ses notifications, même un ADMIN : chaque requête filtre sur userId = X-User-Id.
 * Une notification d'un autre utilisateur répond 404 (on ne dit même pas qu'elle existe).
 */
const notFound = (res) => res.status(404).json({ success: false, message: 'Notification introuvable' });
const mine = (req, extra = {}) => ({ userId: req.user.id, ...extra });

/** GET /api/notifications — filtres read (true / false) et type, pagination */
exports.list = async (req, res, next) => {
  try {
    const filter = mine(req);
    if (req.query.read === 'true' || req.query.read === 'false') filter.read = req.query.read === 'true';
    if (req.query.type) filter.type = req.query.type;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const [total, unread, data] = await Promise.all([
      Notification.countDocuments(filter),
      Notification.countDocuments(mine(req, { read: false })),
      Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    ]);
    res.json({ success: true, total, unread, page, pages: Math.ceil(total / limit), data });
  } catch (err) {
    next(err);
  }
};

/** GET /api/notifications/unread-count — le badge de l'interface */
exports.unreadCount = async (req, res, next) => {
  try {
    res.json({ success: true, data: { unread: await Notification.countDocuments(mine(req, { read: false })) } });
  } catch (err) {
    next(err);
  }
};

/** GET /api/notifications/:id */
exports.getOne = async (req, res, next) => {
  try {
    const notification = await Notification.findOne(mine(req, { _id: req.params.id }));
    if (!notification) return notFound(res);
    res.json({ success: true, data: notification });
  } catch (err) {
    next(err);
  }
};

/** PATCH /api/notifications/:id/read — { read: true } (par défaut) ou { read: false } */
exports.markRead = async (req, res, next) => {
  try {
    const { read = true } = req.body || {};
    if (typeof read !== 'boolean') return res.status(400).json({ success: false, message: 'read doit valoir true ou false' });
    const notification = await Notification.findOneAndUpdate(
      mine(req, { _id: req.params.id }),
      { $set: { read, readAt: read ? new Date() : null } },
      { new: true }
    );
    if (!notification) return notFound(res);
    res.json({ success: true, message: read ? 'Notification lue' : 'Notification non lue', data: notification });
  } catch (err) {
    next(err);
  }
};

/** PATCH /api/notifications/read-all — tout marquer lu */
exports.readAll = async (req, res, next) => {
  try {
    const { modifiedCount } = await Notification.updateMany(mine(req, { read: false }), { $set: { read: true, readAt: new Date() } });
    res.json({ success: true, message: `${modifiedCount} notification(s) marquée(s) lue(s)`, data: { modified: modifiedCount } });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/notifications/:id */
exports.remove = async (req, res, next) => {
  try {
    const notification = await Notification.findOneAndDelete(mine(req, { _id: req.params.id }));
    if (!notification) return notFound(res);
    res.json({ success: true, message: 'Notification supprimée', data: notification });
  } catch (err) {
    next(err);
  }
};
