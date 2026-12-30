const FoundItem = require('../models/FoundItem');
const FoundItemMedia = require('../models/FoundItemMedia');
const outbox = require('../messaging/outbox');
const { createdEvent } = require('../messaging/events');
const { canManage, currentUser } = require('../middlewares/identity');
const { STATUSES, TRANSITIONS, canTransition } = require('../utils/workflow');
const { withPhotos, withPhotosList } = require('../utils/photos');

// Champs modifiables par le client (l'auteur et le statut ne le sont pas par ce biais)
const FIELDS = ['title', 'description', 'category', 'location', 'place', 'date', 'secretDetail'];
const pick = (body) => Object.fromEntries(Object.entries(body || {}).filter(([k]) => FIELDS.includes(k)));

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SORTS = { recent: { createdAt: -1 }, ancien: { createdAt: 1 }, date: { date: -1 } };

/** Filtre MongoDB à partir de l'URL : q, category, status, userId, from, to. Renvoie { filter } ou { error } */
function buildFilter(query) {
  const filter = {};
  if (query.q) {
    const rx = new RegExp(escapeRegex(query.q.trim()), 'i');
    filter.$or = [{ title: rx }, { description: rx }, { place: rx }];
  }
  if (query.category) filter.category = query.category;
  if (query.status) filter.status = query.status;
  if (query.userId) filter.userId = query.userId;
  for (const [param, op] of [['from', '$gte'], ['to', '$lte']]) {
    if (!query[param]) continue;
    const d = new Date(query[param]);
    if (isNaN(d)) return { error: `Date invalide : ${param}=${query[param]}` };
    filter.date = { ...filter.date, [op]: d };
  }
  return { filter };
}

/** Liste paginée et triée */
async function sendList(req, res, extra = {}) {
  const { filter, error } = buildFilter(req.query);
  if (error) return res.status(400).json({ success: false, message: error });
  Object.assign(filter, extra);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const sort = SORTS[req.query.sort] || SORTS.recent;

  const [total, items] = await Promise.all([
    FoundItem.countDocuments(filter),
    FoundItem.find(filter).sort(sort).skip((page - 1) * limit).limit(limit),
  ]);
  res.json({ success: true, total, page, pages: Math.ceil(total / limit), data: await withPhotosList(items) });
}

/**
 * Middleware : l'annonce existe-t-elle (404) ? l'utilisateur a-t-il le droit de la gérer (403) ?
 * Seuls l'auteur, un MODERATOR ou un ADMIN peuvent la modifier, la supprimer ou y ajouter des photos.
 */
exports.loadOwnItem = async (req, res, next) => {
  try {
    // Avec le détail secret : seuls l'auteur, un MODERATOR ou un ADMIN passent ce contrôle
    const item = await FoundItem.findById(req.params.id).select('+secretDetail');
    if (!item) return res.status(404).json({ success: false, message: 'Annonce introuvable' });
    if (!canManage(req.user, item.userId)) {
      return res.status(403).json({ success: false, message: 'Action réservée à l\'auteur, à un modérateur ou à un administrateur' });
    }
    req.item = item;
    next();
  } catch (err) {
    next(err);
  }
};

/** POST /api/found-items — l'auteur est l'utilisateur du token ; publie found-item.created */
exports.create = async (req, res, next) => {
  try {
    const item = await FoundItem.create({ ...pick(req.body), userId: req.user.id });
    // Boîte d'envoi : le message part tout de suite, ou dès que RabbitMQ revient
    await outbox.add('found-item.created', createdEvent(item));
    res.status(201).json({ success: true, message: 'Annonce créée', data: await withPhotos(item) });
  } catch (err) {
    next(err);
  }
};

/** GET /api/found-items — public */
exports.list = async (req, res, next) => {
  try {
    await sendList(req, res);
  } catch (err) {
    next(err);
  }
};

/** GET /api/found-items/mine — mes annonces */
exports.mine = async (req, res, next) => {
  try {
    await sendList(req, res, { userId: req.user.id });
  } catch (err) {
    next(err);
  }
};

/** GET /api/found-items/:id — public ; le détail secret seulement pour l'auteur, un MODERATOR ou un ADMIN */
exports.getOne = async (req, res, next) => {
  try {
    const item = await FoundItem.findById(req.params.id).select('+secretDetail');
    if (!item) return res.status(404).json({ success: false, message: 'Annonce introuvable' });
    if (!canManage(currentUser(req), item.userId)) item.secretDetail = undefined; // retiré de la réponse
    res.json({ success: true, data: await withPhotos(item) });
  } catch (err) {
    next(err);
  }
};

/** PUT /api/found-items/:id — auteur, MODERATOR, ADMIN ; plus de modification une fois FERMÉE */
exports.update = async (req, res, next) => {
  try {
    const { item } = req;
    if (item.status === 'FERMÉE') {
      return res.status(409).json({ success: false, message: 'Annonce fermée (objet restitué) : plus de modification' });
    }
    Object.assign(item, pick(req.body));
    await item.save();
    res.json({ success: true, message: 'Annonce modifiée', data: await withPhotos(item) });
  } catch (err) {
    next(err);
  }
};

/** PATCH /api/found-items/:id/status — { status, comment } */
exports.changeStatus = async (req, res, next) => {
  try {
    const { status, comment } = req.body || {};
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: `Statut invalide (attendu : ${STATUSES.join(', ')})` });
    }
    const { item } = req;
    if (!canTransition(item.status, status)) {
      const allowed = TRANSITIONS[item.status];
      return res.status(409).json({
        success: false,
        message: `Transition interdite : ${item.status} → ${status}` +
          (allowed.length ? ` (autorisé : ${allowed.join(', ')})` : ` (${item.status} est un état final)`),
      });
    }
    const previous = item.status;
    item.status = status;
    if (status === 'FERMÉE') {
      item.closedAt = new Date();
      item.closedReason = typeof comment === 'string' && comment.trim() ? comment : 'Fermée par l\'utilisateur';
    }
    await item.save();
    res.json({ success: true, message: `Statut : ${previous} → ${status}`, data: await withPhotos(item) });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/found-items/:id — l'annonce et ses photos ; publie found-item.deleted */
exports.remove = async (req, res, next) => {
  try {
    const { deletedCount } = await FoundItemMedia.deleteMany({ itemId: req.item._id });
    await req.item.deleteOne();
    // Le Matching Service supprime sa copie et rejette les propositions qui la concernent
    await outbox.add('found-item.deleted', { id: String(req.item._id) });
    res.json({ success: true, message: `Annonce supprimée (et ${deletedCount} photo(s))`, data: req.item });
  } catch (err) {
    next(err);
  }
};
