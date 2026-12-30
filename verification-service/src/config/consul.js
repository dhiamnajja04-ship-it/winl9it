const os = require('os');
const Consul = require('consul');

/**
 * Service de découverte (Consul) — mode « self-registration » :
 * le service s'enregistre au démarrage, vérifie toutes les 30 s qu'il est
 * toujours dans le registre (et se réinscrit sinon), puis se désenregistre à l'arrêt.
 *
 * SERVICE_ADDRESS = adresse annoncée aux autres services :
 *   - en local  : 127.0.0.1 (par défaut)
 *   - en Docker : « hostname » → le hostname du conteneur, propre à chaque instance
 *     (le DNS de Docker le résout) : Consul vérifie chaque instance séparément
 */
const SERVICE_NAME = process.env.SERVICE_NAME || 'verification-service';
const CHECK_MS = 30000;

const consul = new Consul({
  host: process.env.CONSUL_HOST || '127.0.0.1',
  port: Number(process.env.CONSUL_PORT || 8500),
  // Chaque requête abandonne après 2 s : un Consul éteint ne bloque jamais l'arrêt du service
  timeout: 2000,
});

let service = null; // définition envoyée à Consul, gardée pour pouvoir se réinscrire
let registered = false; // true dès que Consul connaît le service : il faudra le désinscrire à l'arrêt
let timer = null;
let stopped = false;

/**
 * Prépare la définition du service puis lance la surveillance.
 * Si Consul n'est pas démarré, le Verification Service continue de fonctionner.
 */
async function register(port) {
  const configured = process.env.SERVICE_ADDRESS || '127.0.0.1';
  const address = configured === 'hostname' ? os.hostname() : configured;
  service = {
    // Identifiant unique par instance : plusieurs instances peuvent tourner en parallèle
    id: `${SERVICE_NAME}-${os.hostname()}-${port}`,
    name: SERVICE_NAME,
    address,
    port,
    tags: ['winl9it', 'verifications'],
    check: {
      http: `http://${address}:${port}/health`,
      interval: '10s',
      timeout: '5s',
      // Une instance en panne depuis 1 minute est retirée du registre
      deregistercriticalserviceafter: '1m',
    },
  };
  await ensureRegistered();
}

/**
 * Demande à Consul la liste de ses services : si le nôtre n'y est pas
 * (Consul redémarré, ou instance retirée après 1 min en panne), on se réinscrit.
 * Une erreur (Consul éteint) est seulement affichée : on réessaie 30 s plus tard.
 */
async function ensureRegistered() {
  try {
    const services = await consul.agent.service.list();
    if (stopped) return; // arrêt en cours : surtout ne pas se réinscrire
    if (!services[service.id]) {
      await consul.agent.service.register(service);
      console.log(
        registered
          ? `🔁 Consul : ${service.id} absent du registre → réinscrit`
          : `✅ Consul : ${service.id} enregistré (${service.address}:${service.port})`
      );
    } else if (!registered) {
      // Consul a gardé l'inscription d'un démarrage précédent (même conteneur)
      console.log(`✅ Consul : ${service.id} déjà inscrit (${service.address}:${service.port})`);
    }
    registered = true;
  } catch (err) {
    console.warn(`⚠️  Consul injoignable (${err.message}) : nouvel essai dans ${CHECK_MS / 1000} s`);
  }

  // setTimeout (et non setInterval) : deux vérifications ne se chevauchent jamais
  if (!stopped) {
    timer = setTimeout(ensureRegistered, CHECK_MS);
    timer.unref(); // ce minuteur n'empêche pas Node de s'arrêter
  }
}

/** Arrêt propre : on arrête la surveillance et le service disparaît tout de suite du registre */
async function deregister() {
  stopped = true;
  clearTimeout(timer);
  if (!registered) return;
  try {
    await consul.agent.service.deregister(service.id);
    console.log(`👋 Consul : ${service.id} désenregistré`);
  } catch (err) {
    console.warn(`⚠️  Consul : désenregistrement impossible (${err.message})`);
  }
  registered = false;
}

/**
 * Adresse d'une instance SAINE d'un autre service (communication synchrone, HTTP) : comme la gateway,
 * on demande à Consul où il se trouve. Renvoie null s'il n'y en a aucune ; lève une erreur si Consul est injoignable.
 */
async function discover(name) {
  const entries = await consul.health.service({ service: name, passing: true });
  if (!entries.length) return null;
  const { Service, Node } = entries[Math.floor(Math.random() * entries.length)]; // une au hasard : la charge est répartie
  return `http://${Service.Address || Node.Address}:${Service.Port}`;
}

module.exports = { register, deregister, discover };
