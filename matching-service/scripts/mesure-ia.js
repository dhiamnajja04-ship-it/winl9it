/**
 * Mesure honnête de l'IA sur 10 paires écrites à la main : npm run ia:mesure (après npm run ia:telecharger)
 * 5 vraies paires (même objet, mots différents) et 5 fausses (même catégorie, objets différents).
 * Affiche l'ancien score (mots communs), la similarité de l'IA et le nouveau score. N'écrit rien en base.
 *   npm run ia:mesure -- --sans-ia     → l'ancien score seulement (pas besoin du modèle)
 */
const { computeCriteria } = require('../src/utils/similarity');
const { computeScore } = require('../src/utils/scoring');
const { loadModel, cosine, MINIMUM } = require('../src/utils/semantic');

const THRESHOLD = 50;
const TUNIS = { lat: 36.8008, lng: 10.18 };
const LAC = { lat: 36.8325, lng: 10.2336 }; // à environ 6 km
// [attendu, catégorie, description perdue, description retrouvée]
const PAIRS = [
  [true, 'Portefeuille', 'Portefeuille en cuir marron', 'Porte-monnaie brun'],
  [true, 'Électronique', 'Smartphone Samsung noir, écran fissuré', 'Téléphone portable foncé avec la vitre cassée'],
  [true, 'Vêtements', 'Manteau bleu marine pour femme', 'Veste longue de couleur foncée, modèle féminin'],
  [true, 'Clés', 'Trousseau avec un porte-clés tour Eiffel', 'Plusieurs clefs attachées à un souvenir de Paris'],
  [true, 'Accessoires', 'Lunettes de vue dans un étui rigide', 'Paire de verres correcteurs rangée dans sa boîte'],
  [false, 'Électronique', 'Casque audio sans fil blanc', 'Téléphone portable avec coque transparente'],
  [false, 'Électronique', 'Appareil photo Canon avec sa sacoche', 'iPhone 13 bleu, écran intact'],
  [false, 'Électronique', 'Calculatrice scientifique Casio', 'iPhone 13 bleu, écran intact'],
  [false, 'Vêtements', 'Écharpe en laine rouge', 'Veste en jean taille M'],
  [false, 'Accessoires', 'Montre dorée pour homme', 'Parapluie noir pliant'],
];

(async () => {
  const embed = process.argv.includes('--sans-ia') ? null : await loadModel();
  const rows = [];
  for (const [vraie, category, a, b] of PAIRS) {
    const lost = { category, description: a, location: TUNIS, date: '2026-12-20' };
    const found = { category, description: b, location: LAC, date: '2026-12-22' };
    const { criteria, details } = computeCriteria(lost, found);
    const ancien = computeScore(criteria);
    const row = { vraie: vraie ? 'oui' : 'non', perdu: a.slice(0, 32), trouve: b.slice(0, 32), ancien,
      proposeAvant: ancien >= THRESHOLD && details.motsCommuns.length > 0 ? 'oui' : 'non' };
    if (embed) {
      row.sens = cosine(await embed(a), await embed(b));
      const proche = row.sens >= MINIMUM;
      row.nouveau = computeScore({ ...criteria, descriptionScore: proche ? Math.max(criteria.descriptionScore, row.sens) : criteria.descriptionScore });
      row.proposeApres = row.nouveau >= THRESHOLD && (details.motsCommuns.length > 0 || proche) ? 'oui' : 'non';
    }
    rows.push(row);
  }
  console.table(rows);
  const bon = (champ) => rows.filter((r) => r[champ] === r.vraie).length;
  console.log(`Sans IA : ${bon('proposeAvant')} bonnes réponses sur 10`);
  if (!embed) return;
  console.log(`Avec IA : ${bon('proposeApres')} bonnes réponses sur 10 (minimum ${MINIMUM}/100)`);
  const vraies = rows.filter((r) => r.vraie === 'oui').map((r) => r.sens);
  const fausses = rows.filter((r) => r.vraie === 'non').map((r) => r.sens);
  const bas = Math.min(...vraies);
  const haut = Math.max(...fausses);
  console.log(`Sens le plus bas d'une vraie paire : ${bas} · le plus haut d'une fausse : ${haut}`);
  console.log(bas > haut
    ? `→ Minimum conseillé sur ces 10 paires : AI_MIN_SIMILARITY=${Math.ceil((bas + haut) / 2)}`
    : '→ Aucun minimum ne sépare parfaitement ces paires : le gain est limité, le dire à l\'oral.');
})().catch((err) => {
  console.error(`❌ ${err.message}\n   Modèle absent ? Lancer d'abord : npm run ia:telecharger`);
  process.exit(1);
});
