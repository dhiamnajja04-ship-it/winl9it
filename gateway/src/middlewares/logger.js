/**
 * Journalisation : une ligne par requête, écrite quand la réponse est terminée.
 *   date  IP  méthode  URL  code  durée  instance  [erreur du proxy]
 * Le token n'est jamais écrit : l'en-tête Authorization n'est pas lu ici,
 * et un éventuel « token=… » dans l'URL est masqué.
 */
module.exports = function logger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    const url = req.originalUrl.replace(/([?&](access_)?token=)[^&]*/gi, '$1***');
    const line = [
      new Date().toISOString(),
      req.ip,
      req.method,
      url,
      res.statusCode,
      `${Date.now() - start}ms`,
      req.instance || '-', // instance choisie dans Consul (voir app.js)
      req.proxyError || '', // ex. EAI_AGAIN pour un 502
    ].join('  ');
    console.log(line.trimEnd());
  });
  next();
};
