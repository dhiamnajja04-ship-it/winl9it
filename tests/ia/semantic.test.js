/**
 * Tests de la partie IA du Matching Service, SANS le vrai modèle : cd tests && npm run ia
 * Un faux modèle (2 nombres par texte) remplace le vrai. On vérifie les règles autour de l'IA
 * (éteinte, active, en panne), pas la qualité du modèle : elle se mesure avec « npm run ia:mesure ».
 */
const test = require('node:test');
const assert = require('node:assert');
const FILE = require.resolve('../../matching-service/src/utils/semantic');

// Le fichier lit AI_MATCHING au chargement : on le recharge pour chaque cas
function charger(valeur) {
  process.env.AI_MATCHING = valeur;
  process.env.AI_MIN_SIMILARITY = '60';
  delete require.cache[FILE];
  return require(FILE);
}
const VECTEURS = { marron: [1, 0], brun: [0.8, 0.6], bleu: [0.5, Math.sqrt(0.75)], rien: [-1, 0] };
const fauxModele = async () => async (texte) => VECTEURS[texte];
const calcul = () => ({
  criteria: { categoryScore: 100, descriptionScore: 10, locationScore: 70, dateScore: 80 },
  details: { motsCommuns: [] },
});
const annonce = (description) => ({ description });

test('IA éteinte : le résultat est rendu tel quel, sans charger le modèle', async () => {
  const ia = charger('off');
  let charge = false;
  await ia.start(async () => { charge = true; });
  const avant = calcul();
  assert.strictEqual(await ia.addSemantic(avant, annonce('marron'), annonce('brun')), avant);
  assert.strictEqual(charge, false);
  assert.strictEqual(ia.state(), 'éteinte');
});

test('IA active, sens proche : descriptionScore monte, les autres critères ne bougent pas', async () => {
  const ia = charger('on');
  await ia.start(fauxModele);
  const { criteria, details } = await ia.addSemantic(calcul(), annonce('marron'), annonce('brun'));
  assert.deepStrictEqual(criteria, { categoryScore: 100, descriptionScore: 80, locationScore: 70, dateScore: 80 });
  assert.strictEqual(details.sensIA, 80);
  assert.strictEqual(details.sensProche, true);
  assert.strictEqual(ia.state(), 'prête');
});

test('IA active, sens trop éloigné : le score des mots communs est gardé', async () => {
  const ia = charger('on');
  await ia.start(fauxModele);
  for (const autre of ['bleu', 'rien']) {
    const { criteria, details } = await ia.addSemantic(calcul(), annonce('marron'), annonce(autre));
    assert.strictEqual(criteria.descriptionScore, 10);
    assert.strictEqual(details.sensProche, false);
  }
});

test('IA active, mots communs meilleurs que le sens : le score ne baisse jamais', async () => {
  const ia = charger('on');
  await ia.start(fauxModele);
  const avant = calcul();
  avant.criteria.descriptionScore = 95;
  const { criteria } = await ia.addSemantic(avant, annonce('marron'), annonce('brun'));
  assert.strictEqual(criteria.descriptionScore, 95);
});

test('Modèle absent : mots communs seulement, le service continue', async () => {
  const ia = charger('on');
  await ia.start(async () => { throw new Error('modèle introuvable'); });
  const avant = calcul();
  assert.strictEqual(await ia.addSemantic(avant, annonce('marron'), annonce('brun')), avant);
  assert.strictEqual(ia.state(), 'indisponible');
});

test('Erreur pendant une comparaison : mots communs seulement', async () => {
  const ia = charger('on');
  await ia.start(async () => async () => { throw new Error('panne'); });
  const avant = calcul();
  assert.strictEqual(await ia.addSemantic(avant, annonce('marron'), annonce('brun')), avant);
});
