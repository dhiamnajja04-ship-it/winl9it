const mongoose = require('mongoose');
const VerificationRequest = require('../models/VerificationRequest');
const VerificationStatus = require('../models/VerificationStatus');
const ReturnMessage = require('../models/ReturnMessage');
const outbox = require('../messaging/outbox');
const { ROUTING_KEYS, statusEvent } = require('../messaging/events');
const { canManage } = require('../middlewares/identity');
const { getJson } = require('../utils/services');
const { readMeeting, fetchFinderId } = require('../utils/meeting');
const { STATUSES, TRANSITIONS, ACTIVE, canTransition } = require('../utils/workflow');

const isModerator = (user) => ['MODERATOR', 'ADMIN'].includes(user.role);
const COMMENT_MAX = 500; // comme decisionComment (VerificationRequest) et comment (VerificationStatus)
const fail = (res, code, message) => res.status(code).json({ success: false, message });

/**
 * La correspondance (matching-service) existe-t-elle, et permet-elle encore une restitution ?
 * allowed : statuts acceptés (demander, approuver : PROPOSÉ ou CONFIRMÉ ; remettre l'objet : CONFIRMÉ)
 */
async function fetchMatch(matchId, allowed = ['PROPOSÉ', 'CONFIRMÉ']) {
  const { status, body } = await getJson('matching-service', `/api/matches/${matchId}`);
  if (status === 404) return { error: [404, 'Correspondance introuvable'] };
  if (status !== 200) return { error: [502, `matching-service : réponse inattendue (${status})`] };
  const match = body.data;
  if (!allowed.includes(match.status)) {
    return { error: [409, `Correspondance ${match.status} : restitution impossible`] };
  }
  return { match };
}

/** Une ligne d'historique (entité VerificationStatus) */
const addHistory = (request, from, user, comment) =>
  VerificationStatus.create({ requestId: request._id, from, to: request.status, by: user.id, role: user.role, comment });

/** Middleware : la demande existe (404) et l'utilisateur est le demandeur, un MODERATOR ou un ADMIN (403) */
exports.loadRequest = async (req, res, next) => {
  try {
    const request = await VerificationRequest.findById(req.params.id);
    if (!request) return fail(res, 404, 'Demande introuvable');
    if (!canManage(req.user, request.requesterId)) {
      return fail(res, 403, 'Demande réservée au demandeur, à un modérateur ou à un administrateur');
    }
    req.request = request;
    next();
  } catch (err) {
    next(err);
  }
};

/** POST /api/verifications — { matchId, proof } : demander la restitution */
exports.create = async (req, res, next) => {
  try {
    const { matchId, proof } = req.body || {};
    if (typeof matchId !== 'string' || !mongoose.isValidObjectId(matchId)) {
      return fail(res, 400, 'matchId invalide (id d\'une correspondance)');
    }
    // La preuve d'abord : inutile d'appeler les autres services si elle est refusée (400)
    await new VerificationRequest({ proof }).validate(['proof']);

    // 1. La correspondance, demandée au Matching Service
    const { match, error } = await fetchMatch(matchId);
    if (error) return fail(res, ...error);

    // 2. Le demandeur doit être l'auteur de l'annonce d'objet perdu, demandée au Lost Item Service
    const lost = mongoose.isValidObjectId(match.lostItemId)
      ? await getJson('lost-item-service', `/api/lost-items/${match.lostItemId}`)
      : { status: 404 };
    if (lost.status === 404) return fail(res, 409, 'L\'annonce d\'objet perdu de cette correspondance n\'existe pas (ou plus)');
    if (lost.status !== 200) return fail(res, 502, `lost-item-service : réponse inattendue (${lost.status})`);
    if (lost.body.data.userId !== req.user.id) {
      return fail(res, 403, 'Seul l\'auteur de l\'annonce d\'objet perdu peut demander la restitution');
    }
    if (lost.body.data.status === 'FERMÉE') return fail(res, 409, 'Cet objet a déjà été restitué');

    // 3. Une seule demande active par correspondance (l'index unique partiel le garantit aussi)
    if (await VerificationRequest.exists({ matchId, status: { $in: ACTIVE } })) {
      return fail(res, 409, 'Une demande est déjà en cours pour cette correspondance');
    }

    const request = await VerificationRequest.create({
      matchId,
      lostItemId: match.lostItemId,
      foundItemId: match.foundItemId,
      requesterId: req.user.id,
      proof,
      finderId: await fetchFinderId(match.foundItemId, req.user.id), // pour le rendez-vous et la discussion
    });
    await addHistory(request, null, req.user, 'Demande créée');
    res.status(201).json({ success: true, message: 'Demande envoyée : un modérateur va la vérifier', data: request });
  } catch (err) {
    next(err);
  }
};

/** GET /api/verifications — un USER voit ses demandes ; MODERATOR / ADMIN voient tout (filtres, pagination) */
exports.list = async (req, res, next) => {
  try {
    const filter = {};
    if (!isModerator(req.user)) filter.requesterId = req.user.id;
    else if (req.query.requesterId) filter.requesterId = req.query.requesterId;
    if (req.query.status) filter.status = req.query.status;
    if (req.query.matchId) filter.matchId = req.query.matchId;

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const [total, data] = await Promise.all([
      VerificationRequest.countDocuments(filter),
      VerificationRequest.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    ]);
    res.json({ success: true, total, page, pages: Math.ceil(total / limit), data });
  } catch (err) {
    next(err);
  }
};

/** GET /api/verifications/:id */
exports.getOne = (req, res) => res.json({ success: true, data: req.request });

/** PUT /api/verifications/:id — { proof } : le demandeur seulement, tant que la demande est EN_ATTENTE */
exports.update = async (req, res, next) => {
  try {
    const { request } = req;
    if (request.requesterId !== req.user.id) return fail(res, 403, 'Seul le demandeur peut modifier sa preuve');
    if (request.status !== 'EN_ATTENTE') return fail(res, 409, `Demande ${request.status} : la preuve ne peut plus changer`);
    if (req.body && req.body.proof !== undefined) request.proof = req.body.proof;
    await request.save();
    res.json({ success: true, message: 'Preuve modifiée', data: request });
  } catch (err) {
    next(err);
  }
};

/** DELETE /api/verifications/:id — le demandeur (si EN_ATTENTE) ou un ADMIN */
exports.remove = async (req, res, next) => {
  try {
    const { request } = req;
    if (req.user.role !== 'ADMIN') {
      if (request.requesterId !== req.user.id) return fail(res, 403, 'Suppression réservée au demandeur ou à un administrateur');
      if (request.status !== 'EN_ATTENTE') return fail(res, 409, `Demande ${request.status} : elle ne peut plus être supprimée`);
    }
    await VerificationStatus.deleteMany({ requestId: request._id });
    await ReturnMessage.deleteMany({ requestId: request._id });
    await request.deleteOne();
    res.json({ success: true, message: 'Demande supprimée', data: request });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/verifications/:id/status — { status, comment } : décision d'un MODERATOR ou d'un ADMIN.
 * Avec APPROUVÉE : { returnPlace, returnAt } en plus, le lieu et la date du rendez-vous de remise.
 */
exports.changeStatus = async (req, res, next) => {
  try {
    const { status, comment } = req.body || {};
    if (!STATUSES.includes(status)) return fail(res, 400, `Statut invalide (attendu : ${STATUSES.join(', ')})`);
    const { request } = req;
    if (!isModerator(req.user)) return fail(res, 403, 'Décision réservée aux rôles MODERATOR, ADMIN');
    if (request.requesterId === req.user.id) return fail(res, 403, 'Vous ne pouvez pas décider de votre propre demande');
    if (!canTransition(request.status, status)) {
      const allowed = TRANSITIONS[request.status];
      return fail(res, 409, `Transition interdite : ${request.status} → ${status}` +
        (allowed.length ? ` (autorisé : ${allowed.join(', ')})` : ` (${request.status} est un état final)`));
    }
    const text = typeof comment === 'string' ? comment.trim() : '';
    // Vérifié AVANT d'enregistrer : sinon la décision serait gardée, puis l'historique refusé (400) et l'événement jamais envoyé
    if (text.length > COMMENT_MAX) return fail(res, 400, `Commentaire : ${COMMENT_MAX} caractères maximum`);
    if (status === 'REFUSÉE' && text.length < 3) return fail(res, 400, 'La raison du refus est obligatoire (comment)');
    let meeting = {}; // lieu et date de la remise (APPROUVÉE)
    if (status === 'APPROUVÉE') {
      const { error: invalid, ...values } = readMeeting(req.body);
      if (invalid) return fail(res, 400, invalid);
      meeting = values;
    }
    if (status === 'APPROUVÉE' || status === 'RESTITUÉE') {
      // La correspondance a pu être rejetée ou supprimée depuis la demande : on la redemande au Matching Service.
      // Remettre l'objet demande une correspondance CONFIRMÉ (l'approbation l'a confirmée, par RabbitMQ)
      const { error } = await fetchMatch(request.matchId, status === 'RESTITUÉE' ? ['CONFIRMÉ'] : undefined);
      if (error) return fail(res, ...error);
    }
    // Ancienne demande, ou Found Item Service éteint à la création : on cherche maintenant qui a trouvé l'objet
    if (status === 'APPROUVÉE' && !request.finderId) meeting.finderId = await fetchFinderId(request.foundItemId, request.requesterId);

    const change = status === 'RESTITUÉE'
      ? { status, returnedAt: new Date() }
      : { status, decidedBy: req.user.id, decisionComment: text || null, decidedAt: new Date(), ...meeting };
    // « Si le statut n'a pas changé entre-temps » : deux modérateurs en même temps → un seul gagne, un seul message part
    const previous = request.status;
    const updated = await VerificationRequest.findOneAndUpdate({ _id: request._id, status: previous }, { $set: change }, { new: true });
    if (!updated) return fail(res, 409, 'La demande a été modifiée entre-temps : rechargez-la');

    await addHistory(updated, previous, req.user, text || undefined);
    await outbox.add(ROUTING_KEYS[status], statusEvent(updated)); // part tout de suite, ou dès que RabbitMQ revient
    res.json({ success: true, message: `Statut : ${previous} → ${status}`, data: updated });
  } catch (err) {
    next(err);
  }
};

/** GET /api/verifications/:id/history */
exports.history = async (req, res, next) => {
  try {
    const data = await VerificationStatus.find({ requestId: req.request._id }).sort({ createdAt: 1, _id: 1 });
    res.json({ success: true, total: data.length, data });
  } catch (err) {
    next(err);
  }
};
