const VerificationRequest = require('../models/VerificationRequest');
const ReturnMessage = require('../models/ReturnMessage');
const Presence = require('../models/Presence');
const { fetchFinderId } = require('../utils/meeting');

/**
 * Discussion entre le propriétaire (requesterId) et la personne qui a trouvé l'objet (finderId).
 *  - Elle s'ouvre seulement quand un modérateur a APPROUVÉ la demande : avant, un faux propriétaire
 *    pourrait demander le détail secret à la personne qui a trouvé l'objet.
 *  - Après RESTITUÉE (objet remis), elle se lit mais ne s'écrit plus.
 *  - MODERATOR et ADMIN peuvent lire (en cas de problème), jamais écrire.
 */
const OPEN = ['APPROUVÉE', 'RESTITUÉE']; // statuts où la conversation existe
const ONLINE_MS = 45000; // « en ligne » : vu il y a moins de 45 s
const MAX_MESSAGES = 200;

const LABELS = { PROPRIÉTAIRE: 'Propriétaire', TROUVEUR: 'Personne qui a trouvé l\'objet' };
const fail = (res, code, message) => res.status(code).json({ success: false, message });

/** Rôle d'un utilisateur dans la conversation, ou null s'il n'en fait pas partie */
function roleOf(request, userId) {
  if (request.requesterId === userId) return 'PROPRIÉTAIRE';
  if (request.finderId && request.finderId === userId) return 'TROUVEUR';
  return null;
}

/** Anciennes demandes : finderId n'était pas enregistré, on le cherche une fois et on le garde */
async function ensureFinder(request) {
  if (request.finderId || !OPEN.includes(request.status)) return request;
  const finderId = await fetchFinderId(request.foundItemId, request.requesterId);
  if (finderId) {
    await VerificationRequest.updateOne({ _id: request._id }, { $set: { finderId } });
    request.finderId = finderId;
  }
  return request;
}

/** « En ligne » et dernière connexion d'une personne */
async function presenceOf(userId) {
  const seen = await Presence.findOne({ userId });
  return {
    online: Boolean(seen) && Date.now() - seen.lastSeenAt.getTime() < ONLINE_MS,
    lastSeenAt: seen ? seen.lastSeenAt : null,
  };
}

const messageView = (message, request, userId) => ({
  _id: message._id,
  author: roleOf(request, message.authorId), // un rôle, jamais un nom ni un id
  mine: message.authorId === userId,
  text: message.text,
  createdAt: message.createdAt,
  readAt: message.readAt,
});

/** Une conversation, vue par un utilisateur (myRole = null : un modérateur qui lit) */
async function conversationView(request, userId) {
  const myRole = roleOf(request, userId);
  const otherId = myRole === 'PROPRIÉTAIRE' ? request.finderId : request.requesterId;
  const [last, unread, other] = await Promise.all([
    ReturnMessage.findOne({ requestId: request._id }).sort({ createdAt: -1, _id: -1 }),
    myRole ? ReturnMessage.countDocuments({ requestId: request._id, authorId: { $ne: userId }, readAt: null }) : 0,
    myRole && otherId ? presenceOf(otherId) : null, // la dernière connexion : pour l'autre personne seulement
  ]);
  const lastMessage = last && messageView(last, request, userId);
  return {
    _id: request._id,
    status: request.status,
    lostItemId: request.lostItemId,
    foundItemId: request.foundItemId,
    myRole,
    otherLabel: myRole ? LABELS[myRole === 'PROPRIÉTAIRE' ? 'TROUVEUR' : 'PROPRIÉTAIRE'] : null,
    returnPlace: request.returnPlace || null,
    returnAt: request.returnAt || null,
    canWrite: Boolean(myRole && request.finderId) && request.status === 'APPROUVÉE',
    unread,
    lastMessage: lastMessage && { text: lastMessage.text, mine: lastMessage.mine, createdAt: lastMessage.createdAt },
    other,
  };
}

/** Middleware : la demande existe (404), l'utilisateur a le droit de lire (403), la discussion est ouverte (409) */
exports.loadConversation = async (req, res, next) => {
  try {
    const request = await VerificationRequest.findById(req.params.id);
    if (!request) return fail(res, 404, 'Conversation introuvable');
    await ensureFinder(request);
    req.myRole = roleOf(request, req.user.id);
    if (!req.myRole && !['MODERATOR', 'ADMIN'].includes(req.user.role)) {
      return fail(res, 403, 'Conversation réservée au propriétaire et à la personne qui a trouvé l\'objet');
    }
    // Écrire ou marquer lu : seulement les deux personnes, pas les modérateurs
    if (!req.myRole && req.method !== 'GET') {
      return fail(res, 403, 'Seules les deux personnes concernées peuvent écrire');
    }
    if (!OPEN.includes(request.status)) {
      return fail(res, 409, 'La discussion s\'ouvre quand un modérateur a approuvé la demande');
    }
    req.request = request;
    next();
  } catch (err) {
    next(err);
  }
};

/** POST /api/verifications/presence — « je suis là » : dernière connexion = maintenant ; renvoie mes messages non lus */
exports.presence = async (req, res, next) => {
  try {
    const userId = req.user.id;
    await Presence.updateOne({ userId }, { $set: { lastSeenAt: new Date() } }, { upsert: true });
    const mine = await VerificationRequest.find({ status: { $in: OPEN }, $or: [{ requesterId: userId }, { finderId: userId }] }).distinct('_id');
    const unread = await ReturnMessage.countDocuments({ requestId: { $in: mine }, authorId: { $ne: userId }, readAt: null });
    res.json({ success: true, data: { unread } });
  } catch (err) {
    // Deux « je suis là » au même instant (deux onglets) : l'autre a déjà créé la ligne
    if (err.code === 11000) return res.json({ success: true, data: { unread: 0 } });
    next(err);
  }
};

/** GET /api/verifications/conversations — les miennes, la plus récemment active en premier */
exports.conversations = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const requests = await VerificationRequest.find({ status: { $in: OPEN }, $or: [{ requesterId: userId }, { finderId: userId }] })
      .sort({ decidedAt: -1 }).limit(50);
    await Promise.all(requests.map(ensureFinder));
    // Personne en face (annonce retrouvée supprimée) : pas de conversation
    const data = await Promise.all(requests.filter((r) => r.finderId).map((r) => conversationView(r, userId)));
    const activity = (c) => (c.lastMessage ? c.lastMessage.createdAt.getTime() : 0);
    data.sort((a, b) => activity(b) - activity(a));
    res.json({ success: true, total: data.length, data });
  } catch (err) {
    next(err);
  }
};

/** GET /api/verifications/:id/messages — la conversation et ses derniers messages, du plus ancien au plus récent */
exports.read = async (req, res, next) => {
  try {
    const { request, user } = req;
    const [conversation, messages] = await Promise.all([
      conversationView(request, user.id),
      ReturnMessage.find({ requestId: request._id }).sort({ createdAt: -1, _id: -1 }).limit(MAX_MESSAGES),
    ]);
    res.json({ success: true, data: { conversation, messages: messages.reverse().map((m) => messageView(m, request, user.id)) } });
  } catch (err) {
    next(err);
  }
};

/** POST /api/verifications/:id/messages — { text } : tant que l'objet n'est pas remis */
exports.write = async (req, res, next) => {
  try {
    const { request, user } = req;
    if (request.status !== 'APPROUVÉE') return fail(res, 409, 'Objet remis : la conversation est terminée');
    if (!request.finderId) return fail(res, 409, 'La personne qui a trouvé l\'objet n\'est plus joignable');
    const { text } = req.body || {};
    if (typeof text !== 'string') return fail(res, 400, 'text obligatoire (texte)');
    const message = await ReturnMessage.create({ requestId: request._id, authorId: user.id, text });
    res.status(201).json({ success: true, message: 'Message envoyé', data: messageView(message, request, user.id) });
  } catch (err) {
    next(err);
  }
};

/** PATCH /api/verifications/:id/messages/read — les messages reçus deviennent lus (« Vu » chez l'autre personne) */
exports.markRead = async (req, res, next) => {
  try {
    const { modifiedCount } = await ReturnMessage.updateMany(
      { requestId: req.request._id, authorId: { $ne: req.user.id }, readAt: null },
      { $set: { readAt: new Date() } }
    );
    res.json({ success: true, message: `${modifiedCount} message(s) lu(s)`, data: { modified: modifiedCount } });
  } catch (err) {
    next(err);
  }
};
