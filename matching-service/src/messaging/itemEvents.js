const Item = require('../models/Item');
const Match = require('../models/Match');
const { computeCriteria, validateItem } = require('../utils/similarity');
const { computeScore } = require('../utils/scoring');
const { addSemantic } = require('../utils/semantic');
const { isTaken } = require('../utils/exclusivity');
const { archivePostsOfMatches } = require('../utils/postSync');
const { publishMatchCreated } = require('./matchEvents');
const InvalidMessage = require('./InvalidMessage');

/**
 * Traitement des messages « objet perdu publié » et « objet retrouvé publié » (RabbitMQ) :
 *   1. vérifier le message ;
 *   2. garder une copie minimale de l'objet ;
 *   3. le comparer aux objets de l'autre type et de même catégorie (calcul de score existant) ;
 *   4. créer une correspondance PROPOSÉ si le score atteint le seuil (MATCH_THRESHOLD, 50 par défaut)
 *      ET si les descriptions ont au moins un mot en commun,
 *      puis publier match.created (notification aux deux auteurs).
 * Un message reçu deux fois ne crée aucun doublon (index uniques sur la copie et sur la paire).
 */
const TYPES = { 'lost-item.created': 'LOST', 'found-item.created': 'FOUND' };
const CATEGORIES = Match.schema.path('category').enumValues;

// Seuil : un nombre entre 0 et 100, sinon 50. (Avec Number('abc') = NaN, « score < NaN » serait
// toujours faux : toutes les paires seraient créées.)
function readThreshold(raw = process.env.MATCH_THRESHOLD) {
  if (raw === undefined || raw === '') return 50;
  const n = Number(raw);
  if (Number.isFinite(n) && n >= 0 && n <= 100) return n;
  console.warn(`⚠️  MATCH_THRESHOLD invalide (« ${raw} ») : seuil de 50 utilisé`);
  return 50;
}
const THRESHOLD = readThreshold();


/** Contenu JSON d'un message, ou InvalidMessage */
function parseJson(content) {
  try {
    return JSON.parse(content.toString('utf8'));
  } catch (err) {
    throw new InvalidMessage('JSON invalide');
  }
}

/** Lit et vérifie un message ; renvoie { type, item } ou lève InvalidMessage */
function parseMessage(routingKey, content) {
  const type = TYPES[routingKey];
  if (!type) throw new InvalidMessage(`clé de routage inconnue : ${routingKey}`);

  const data = parseJson(content);
  const errors = validateItem(data, 'message');
  if (data && typeof data === 'object') {
    if (data.id && typeof data.id !== 'string') errors.push('message.id doit être un texte');
    if (data.category && !CATEGORIES.includes(data.category)) {
      errors.push(`message.category inconnue (attendu : ${CATEGORIES.join(', ')})`);
    }
    if (typeof data.description === 'string' && data.description.length > 2000) errors.push('message.description trop longue (2000 max)');
    if (typeof data.userId !== 'string' || !data.userId.trim()) errors.push('message.userId est obligatoire');
  }
  if (errors.length) throw new InvalidMessage(errors.join(' · '));

  const { id, category, description, location, date, userId } = data;
  return { type, item: { itemId: id, category, description, location: { lat: location.lat, lng: location.lng }, date: new Date(date), userId } };
}

/** Copie minimale (upsert) : un message reçu deux fois met à jour la même copie */
async function saveCopy(type, item) {
  const save = () => Item.updateOne({ type, itemId: item.itemId }, { $set: item }, { upsert: true, runValidators: true });
  try {
    await save();
  } catch (err) {
    if (err.code !== 11000) throw err;
    await save(); // deux instances ont inséré la même copie au même moment : la 2e met à jour
  }
}

/** Traite un message ; renvoie un résumé pour le journal */
async function handleItemMessage(routingKey, content) {
  const { type, item } = parseMessage(routingKey, content);

  // Copie d'abord, comparaison ensuite : si un objet perdu et son objet retrouvé arrivent en même
  // temps sur deux instances, au moins l'une des deux voit l'autre copie
  await saveCopy(type, item);
  const others = await Item.find({ type: type === 'LOST' ? 'FOUND' : 'LOST', category: item.category });

  const summary = { routingKey, itemId: item.itemId, compared: others.length, created: [], belowThreshold: 0, skipped: 0 };
  for (const other of others) {
    const lost = type === 'LOST' ? item : other;
    const found = type === 'LOST' ? other : item;
    // IA éteinte ou indisponible : addSemantic rend le résultat tel quel
    const { criteria, details } = await addSemantic(computeCriteria(lost, found), lost, found);
    const score = computeScore(criteria);
    // Sous le seuil, ou AUCUN mot en commun : pas de proposition. Comme on ne compare que la même catégorie,
    // la catégorie donne toujours ses 30 points ; avec une date et un lieu proches, deux objets sans rapport
    // (un appareil photo et un iPhone) dépasseraient le seuil de 50 sans un seul mot commun.
    // Avec l'IA, un sens assez proche remplace le mot commun (« porte-monnaie » et « portefeuille »).
    const lien = details.motsCommuns.length > 0 || details.sensProche === true;
    if (score < THRESHOLD || !lien) {
      summary.belowThreshold++;
      continue;
    }
    // Règle métier : pas de nouvelle proposition sur un objet déjà confirmé ou restitué
    if (await isTaken(lost.itemId, found.itemId)) {
      summary.skipped++;
      continue;
    }
    try {
      const match = await Match.create({
        lostItemId: lost.itemId,
        foundItemId: found.itemId,
        category: item.category,
        criteria,
        score,
        notes: `Proposition automatique (${routingKey}) : ${details.distanceKm} km, ${details.ecartJours} j, mots communs : ${
          details.motsCommuns.join(', ') || 'aucun'}${
          details.sensIA === undefined ? '' : `, sens comparé par IA : ${details.sensIA}/100`}`.slice(0, 500),
        history: [{ from: null, to: 'PROPOSÉ', comment: `Création automatique (RabbitMQ, ${routingKey})` }],
      });
      summary.created.push({ id: String(match._id), lostItemId: lost.itemId, foundItemId: found.itemId, score });
      await publishMatchCreated(match); // « correspondance trouvée » : notification aux deux auteurs
    } catch (err) {
      if (err.code !== 11000) throw err;
      summary.skipped++; // la paire existe déjà (message reçu deux fois, ou correspondance saisie à la main)
    }
  }
  return summary;
}

/**
 * lost-item.deleted / found-item.deleted : l'annonce n'existe plus. Sa copie est supprimée (elle ne sera plus
 * comparée) et ses propositions sont rejetées ; une correspondance déjà confirmée ou restituée ne change pas.
 * Reçu deux fois : la 2e fois, il n'y a plus rien à faire.
 */
async function handleItemDeleted(routingKey, content) {
  const type = routingKey.startsWith('lost-item') ? 'LOST' : 'FOUND';
  const data = parseJson(content);
  if (!data || typeof data.id !== 'string' || !data.id.trim()) throw new InvalidMessage('message.id est obligatoire (texte)');

  const { deletedCount } = await Item.deleteOne({ type, itemId: data.id });
  const proposals = await Match.find({ [type === 'LOST' ? 'lostItemId' : 'foundItemId']: data.id, status: 'PROPOSÉ' });
  for (const match of proposals) {
    match.setStatus('REJETÉ', 'Rejet automatique : annonce supprimée');
    await match.save();
  }
  if (proposals.length) await archivePostsOfMatches(proposals.map((m) => m._id), 'Annonce supprimée');
  return `${data.id} : copie ${deletedCount ? 'supprimée' : 'déjà absente'}, ${proposals.length} proposition(s) rejetée(s)`;
}

module.exports = { handleItemMessage, handleItemDeleted, parseMessage, InvalidMessage, TYPES, THRESHOLD };
