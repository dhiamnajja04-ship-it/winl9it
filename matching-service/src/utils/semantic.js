/**
 * IA : comparer le SENS de deux descriptions (« porte-monnaie brun » et « portefeuille marron »
 * n'ont aucun mot commun, mais veulent dire la même chose).
 *
 * Un petit modèle multilingue transforme chaque description en une liste de nombres (un vecteur).
 * Deux textes de sens proche donnent deux vecteurs proches : on mesure leur similarité cosinus.
 *
 * - AI_MATCHING=on pour l'activer. Éteinte (par défaut), rien n'est chargé et le calcul reste celui des mots communs.
 * - Le modèle tourne ICI, dans le service : aucune annonce n'est envoyée sur internet, aucune clé.
 * - Il est téléchargé une fois (npm run ia:telecharger), puis relu sur le disque : pas besoin d'internet ensuite.
 * - Modèle absent ou en erreur : on revient aux mots communs, le service continue.
 * L'IA propose seulement ; c'est toujours un modérateur qui décide.
 */
const path = require('path');

const MODEL = 'Xenova/paraphrase-multilingual-MiniLM-L12-v2';
const CACHE_DIR = process.env.AI_CACHE_DIR || path.join(__dirname, '..', '..', 'modeles');
const enabled = process.env.AI_MATCHING === 'on';

// En dessous de cette similarité (0 à 100), le sens est jugé trop éloigné et ne compte pas.
// 60 est une valeur de départ : la régler d'après « npm run ia:mesure ».
function readMinimum(raw = process.env.AI_MIN_SIMILARITY) {
  const n = Number(raw);
  if (raw === undefined || raw === '') return 60;
  if (Number.isFinite(n) && n > 0 && n <= 100) return n;
  console.warn(`⚠️  AI_MIN_SIMILARITY invalide (« ${raw} ») : 60 utilisé`);
  return 60;
}
const MINIMUM = readMinimum();

let state = enabled ? 'chargement' : 'éteinte'; // affiché par /health
let loading = null; // une seule promesse : le modèle n'est chargé qu'une fois
const vectors = new Map(); // description → vecteur (évite de recalculer les mêmes textes)
const MAX_VECTORS = 1000;

/** Charge le modèle ; download = true seulement dans le script de téléchargement */
async function loadModel({ download = false } = {}) {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.cacheDir = CACHE_DIR;
  env.allowRemoteModels = download; // le service lui-même ne va jamais sur internet
  const extractor = await pipeline('feature-extraction', MODEL, { dtype: 'q8' });
  // normalize : vecteurs de longueur 1, la similarité cosinus est alors un simple produit
  return async (text) => (await extractor(text, { pooling: 'mean', normalize: true })).data;
}

/** Prépare l'IA ; renvoie la fonction texte → vecteur, ou null si elle est éteinte ou indisponible */
function start(load = loadModel) {
  if (!enabled) return Promise.resolve(null);
  if (!loading) {
    loading = load()
      .then((embed) => {
        state = 'prête';
        console.log(`🧠 IA prête : comparaison du sens des descriptions (minimum ${MINIMUM}/100)`);
        return embed;
      })
      .catch((err) => {
        state = 'indisponible';
        console.warn(`⚠️  IA indisponible, mots communs seulement : ${err.message}`);
        return null;
      });
  }
  return loading;
}

async function vectorOf(embed, text) {
  if (!vectors.has(text)) {
    if (vectors.size >= MAX_VECTORS) vectors.delete(vectors.keys().next().value); // le plus ancien
    vectors.set(text, await embed(text));
  }
  return vectors.get(text);
}

/** Similarité cosinus de deux vecteurs de longueur 1, ramenée entre 0 et 100 */
function cosine(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return Math.round(Math.min(Math.max(sum, 0), 1) * 100);
}

/** Similarité du sens de deux textes (0 à 100), ou null si l'IA est éteinte ou en erreur */
async function semanticSimilarity(a, b) {
  const embed = await start();
  if (!embed) return null;
  try {
    return cosine(await vectorOf(embed, a), await vectorOf(embed, b));
  } catch (err) {
    console.warn(`⚠️  IA en erreur sur une comparaison, mots communs seulement : ${err.message}`);
    return null;
  }
}

/**
 * Complète le résultat de computeCriteria : descriptionScore = le meilleur entre les mots communs et le sens.
 * Catégorie, lieu, date et poids ne changent pas. IA éteinte : le résultat est rendu tel quel.
 */
async function addSemantic(result, lost, found) {
  const sens = await semanticSimilarity(lost.description, found.description);
  if (sens === null) return result;
  const sensProche = sens >= MINIMUM;
  return {
    criteria: {
      ...result.criteria,
      descriptionScore: sensProche ? Math.max(result.criteria.descriptionScore, sens) : result.criteria.descriptionScore,
    },
    details: { ...result.details, sensIA: sens, sensProche },
  };
}

module.exports = { start, addSemantic, loadModel, cosine, state: () => state, MODEL, CACHE_DIR, MINIMUM };
