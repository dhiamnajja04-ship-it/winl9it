const Consul = require('consul');

/**
 * Découverte des services : la gateway demande à Consul les instances SAINES
 * (check « passing ») d'un service. Aucune adresse n'est écrite en dur.
 */
const consul = new Consul({
  host: process.env.CONSUL_HOST || '127.0.0.1',
  port: Number(process.env.CONSUL_PORT || 8500),
  // Consul injoignable → erreur en 2 s au maximum (la gateway répond alors 503)
  timeout: 2000,
});

// Position du tourniquet (round-robin) pour chaque service
const nextIndex = {};

/** Instances saines d'un service : [{ id, address, port }] */
async function healthyInstances(serviceName) {
  const entries = await consul.health.service({ service: serviceName, passing: true });
  return entries.map(({ Service, Node }) => ({
    id: Service.ID,
    // Adresse annoncée par le service, sinon celle du nœud Consul
    address: Service.Address || Node.Address,
    port: Service.Port,
  }));
}

/**
 * Choisit une instance saine, chacune à son tour (round-robin) pour répartir la charge.
 * Renvoie null s'il n'y en a aucune ; lève une erreur si Consul est injoignable.
 */
async function pickInstance(serviceName) {
  const instances = await healthyInstances(serviceName);
  if (instances.length === 0) return null;
  const i = (nextIndex[serviceName] || 0) % instances.length;
  nextIndex[serviceName] = i + 1;
  return instances[i];
}

module.exports = { healthyInstances, pickInstance };
