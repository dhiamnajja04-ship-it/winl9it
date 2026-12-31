/** Télécharge une fois le modèle d'IA dans AI_CACHE_DIR, et vérifie qu'il se relit SANS internet : npm run ia:telecharger */
const { loadModel, MODEL, CACHE_DIR } = require('../src/utils/semantic');

(async () => {
  console.log(`Téléchargement de ${MODEL} dans ${CACHE_DIR}…`);
  await loadModel({ download: true });
  const embed = await loadModel(); // téléchargement interdit : lecture sur le disque
  const vector = await embed('Portefeuille en cuir marron');
  console.log(`✅ Modèle prêt et relu sans internet (${vector.length} nombres par description)`);
})().catch((err) => {
  console.error(`❌ ${err.message}`);
  process.exit(1);
});
