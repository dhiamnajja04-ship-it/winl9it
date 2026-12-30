/** Message RabbitMQ impossible à traiter : il va dans la file d'erreurs, sans bloquer les suivants */
class InvalidMessage extends Error {}

module.exports = InvalidMessage;
