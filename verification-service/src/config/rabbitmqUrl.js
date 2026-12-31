/**
 * Adresse de RabbitMQ : RABBITMQ_URL si elle est donnée, sinon construite à partir de
 * RABBITMQ_USER / RABBITMQ_PASS (fichier .env, jamais commité) et RABBITMQ_HOST (localhost par défaut).
 * Aucun mot de passe n'est écrit dans le code.
 */
function rabbitmqUrl(env = process.env) {
  if (env.RABBITMQ_URL) return env.RABBITMQ_URL;
  const user = encodeURIComponent(env.RABBITMQ_USER || 'guest');
  const pass = encodeURIComponent(env.RABBITMQ_PASS || 'guest');
  return `amqp://${user}:${pass}@${env.RABBITMQ_HOST || 'localhost'}:5672`;
}

/** Même adresse sans le mot de passe, pour les messages */
const hidePassword = (url) => url.replace(/\/\/([^:/@]+):[^@]*@/, '//$1:***@');

module.exports = { rabbitmqUrl, hidePassword };
