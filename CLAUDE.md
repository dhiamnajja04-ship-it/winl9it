# WinL9it — mémo pour reprendre le travail

Projet ESPRIT : objets perdus / retrouvés en microservices Node.js. Contrats : [docs/CONTRATS.md](docs/CONTRATS.md).
Dépôt `dhiamnajja04-ship-it/winl9it`, branche de travail **`integration`** (créée depuis `matching-service`).

## Règles

- Répondre en **français**, simplement : chaque membre doit défendre son code à l'oral.
- Jamais de push sur `main`, de `--force`, de `docker compose down -v`, ni de `.env` dans Git.
  Ne signer aucun commit au nom d'un membre. Fusion vers `main` : seulement avec l'accord de Dhia.
- Ne jamais affaiblir ni supprimer un test ; montrer les vrais résultats. Après chaque phase : tests verts +
  aucun secret dans Git → commit en français, push de `integration`.
- Même structure que `matching-service/` pour chaque service : Express, Mongoose, Consul, `/health`, Swagger,
  Dockerfile, .dockerignore, .env.example, README, collection Postman. Code simple, commentaires en français.

## Commandes

```bash
# Windows : Docker Desktop doit être lancé ; dans Git Bash, ajouter le CLI au PATH :
export PATH="/c/Users/dhiam/AppData/Local/Programs/DockerDesktop/resources/bin:$PATH"
docker compose up -d --build                 # à la racine : toute la pile (.env et gateway/.env requis)
cd gateway && npm run token -- --postman     # tokens de test (2 h) pour newman
npx newman run <collection> -g gateway/postman/tokens.postman_globals.json --env-var baseUrl=http://localhost:3000
```

Pièges Windows : curl de Git Bash abîme les accents dans `-d` (utiliser node `fetch`) ; dans un conteneur,
`wget localhost` vise `::1` (utiliser `127.0.0.1`) ; `rm -rf` sur une jonction supprime la cible.

## Décisions prises en route

- Gateway : un `GET` public envoyé **avec** un token le fait vérifier et transmet l'utilisateur (« mes annonces »,
  détail secret). matching-service : `gatewayIdentity` ne remplace plus `?userId=` en `GET` (filtre, pas identité).
- Événements `lost-item.deleted` / `found-item.deleted` ajoutés : matching supprime la copie et rejette les `PROPOSÉ`.
- Données de test nettoyées en phase 7 après sauvegarde vérifiée (`C:\Users\dhiam\Desktop\winl9it-sauvegardes`, mongodump).
  Les 16 correspondances `DEMO-*` (seed du Matching Service) sont gardées. Le compte `ahmed@gmail.com` n'est PAS un compte
  de test (inscription humaine par l'interface) : ne pas le supprimer.
- Démo : `node demo/seed-demo.js [--reset]` (mot de passe dans `demo/comptes-demo.txt`, ignoré par Git) ; scénario `docs/DEMO.md`.
- Ancienne interface du Matching Service : seulement sur 3004 (l'ancien test Edge `ui-test.js` n'a plus de sens sur 3000 ;
  sa partie 3004 passe : `.outils/ui-test-3004.js`, 6/6).
- Interface : chaque navigation a son propre conteneur ; `#app[data-nav]` + `aria-busy` indiquent la fin du chargement
  (le test attend dessus) ; une erreur non attrapée s'affiche dans un message.
- Photos de test : `tests/files/` (photo.jpg, photo.png, faux.jpg, trop-gros.jpg).
- matching : `config/rabbitmq.js` ne charge plus rien de `messaging/` (dépendance circulaire cassée) ; les clés sont données
  par `server.js` (`rabbitmq.start(handler, { keys, whenConnected })`). Ne jamais lancer `require('./src/server.js')` pour un test : ça démarre le service.
- Revue de sécurité (8 points, commits « Sécurité (n/8) ») : gateway → `400` sur `//`, `\`, `%5C` ; créer une correspondance
  (`POST /api/matches`, `/auto`) = MODERATOR, ADMIN (revérifié par matching : `requireModerator`) ; une lecture sans token reçoit
  `X-User-Role: ANONYMOUS` (matching cache alors les brouillons ; sans aucun en-tête, sur 3004 seul, pas de contrôle).
- Connexion : 10 échecs / 15 min par IP (`LOGIN_LIMIT_MAX`, `LOGIN_LIMIT_WINDOW_S`), compteur en mémoire. La collection User
  fait 7 connexions ratées : avant de la relancer dans les 15 min, `docker compose restart gateway`.
- newman change lui-même `\` en `/` : le test des chemins avec `\` est un script Node (`tests/securite/antislash.test.js`).
- Bash (heredoc, `sed`) mange les `\` : écrire les fichiers contenant `\` avec l'outil d'édition ou `String.fromCharCode(92)`.

## Avancement

| Phase | Contenu | État |
|---|---|---|
| 0 | Contrats (`docs/CONTRATS.md`), ce fichier | ✅ |
| 1 | user-service (3001) + gateway : routes publiques / privées — 153 assertions | ✅ |
| 2 | lost-item-service (3002) — 126 assertions ; boîte d'envoi ; lost-item.deleted | ✅ |
| 3 | found-item-service (3003) — 143 assertions ; détail secret | ✅ |
| 4 | verification-service (3005) — 115 assertions ; HTTP via Consul ; concurrence | ✅ |
| 5 | notification-service (3006) — 75 assertions ; matching publie match.created (boîte d'envoi) | ✅ |
| 6 | Interface unique (gateway/public) — test Edge 24/24 | ✅ |
| 7 | Compose final, parcours complet (58), tous les tests (982 via 3000 ; 172 + 58 sur 3004 ; 429, 503 ; RabbitMQ 41 ; Edge 24), sauvegarde + nettoyage, démo, README, fiches | ✅ |
| 7 bis | Clone propre de `b0b2f87` en suivant le README : 982 assertions, 0 échec ; Edge 24/24 | ✅ |
| 8 | Revue de sécurité, 8 points (un test avant chaque correction, un commit par point) : 1372 assertions, 0 échec ; Edge 26/26 ; 429, connexions ratées, 503 | ✅ |
| 9 | Ajouts (rendez-vous, discussion, nouvelle interface, IA) : patch `ajouts-complets.patch` appliqué ; IA éteinte : 1169 assertions, 0 échec ; Edge 26/26 ; `npm run ia` 6/6 ; contrôle interface 6/6 | ✅ |
| 10 | IA : modèle téléchargé (volume `ia_modeles`) ; `ia:mesure` : sans IA 5/10, avec IA 9/10 (minimum 60) mais aucun minimum ne sépare les 10 paires (vraie la plus basse 37, fausse la plus haute 57) → **`AI_MATCHING=off`** | ✅ éteinte |

Pile Docker : consul, mongo, mongo-matching, rabbitmq, user, lost-item, found-item, verification, notification, matching, gateway.

Tous les tests : `cd tests && npm install && npm run all` (10 collections + script des chemins « \ » : 1169 assertions via 3000 ;
`npm run all:3004` ajoute Matching 172 et Revue 103 sur 3004 seul : 1444) puis `npm run interface` (Edge, 26), `npm run ia` (6)
et, depuis la racine, `node --test tests/controle/interface.test.js` (6).
Tests à garder verts : User (161), Lost Item (126), Found Item (143), Verification (153), Rendez-vous et discussion (72),
Notification (75), via 3000, depuis la racine ;
collection Matching (172, sur 3004 et via 3000), collection Revue (103, sur 3004 et via 3000), sécurité gateway
(dossiers 1–5 et 8 : 99 ; 6 : 429 → 3 ; 7 : 503 → 4 ; 9 : connexions ratées → 21), chemins « \ » (7), parcours (58),
scénarios RabbitMQ (`npm run simulate` : match, faible, doublon, invalide). Marche à suivre : `tests/README.md`.

## Outils de test (hors Git)

Dossier `.outils/` (ignoré par `.git/info/exclude`, jamais commité) :
`pm.js` (générateur de collections Postman), `build-user.js`, `build-items.js lost|found`, `build-item-swagger.js lost|found`,
`lib.js` (appels gateway, publication RabbitMQ, files), `events-lost.js`, `events-found.js`, `events-deleted.js lost|found`,
`events-notification.js` (doublons, invalides, match.created gardé si RabbitMQ coupé), `build-notification.js`, `build-notification-swagger.js`,
`events-verification.js` (concurrence, 503, RabbitMQ coupé, idempotence), `build-verification.js`, `build-verification-swagger.js`,
`ui-integration.js` (parcours complet dans Edge : 24 vérifications ; playwright-core dans le scratchpad `ui-test/`),
`build-parcours.js`, `make-demo-images.js`, `ui-test-3004.js`,
`cleanup.js` (supprime les comptes `@test.tn` restés), `make-images.js`, `ui-test.js`, `swagger-test.js` (Edge, playwright-core),
`build-securite.js 1 2 3 5 6 7 8` (tests de la revue de sécurité : repart TOUJOURS des collections de `b0b2f87` et ajoute
les points demandés ; le point 4 est testé dans Edge, `tests/interface/interface.test.js`), `run.js <collection> [--no-tokens] [args newman]`
(newman + liste des échecs + total).

## Reprendre ici : ce qui reste

**IA (faite le 31/12, restée éteinte)** : pour refaire la mesure, à la racine, `docker compose run --rm --no-deps matching-service npm run ia:telecharger`, puis
`… npm run ia:mesure` ; si un minimum est conseillé : `AI_MATCHING=on` et `AI_MIN_SIMILARITY=<valeur>` dans le `.env` racine,
relancer matching-service, `/health` doit afficher `"ia":"prête"`, relancer `npm run all`. Mesure mauvaise ou test rouge :
`AI_MATCHING=off`. Demander avant `node demo/seed-demo.js --reset`. Pas de pull request sans accord.
Le test Edge du point 4 clique le bouton « Annuler » de la fenêtre `ask()` (plus de `prompt()` natif depuis les ajouts).
