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
- Base matching polluée par les `SIM-*` des tests : à nettoyer en phase 7 APRÈS sauvegarde (mongodump).
- Photos de test : `tests/files/` (photo.jpg, photo.png, faux.jpg, trop-gros.jpg).

## Avancement

| Phase | Contenu | État |
|---|---|---|
| 0 | Contrats (`docs/CONTRATS.md`), ce fichier | ✅ |
| 1 | user-service (3001) + gateway : routes publiques / privées — 153 assertions | ✅ |
| 2 | lost-item-service (3002) — 126 assertions ; boîte d'envoi ; lost-item.deleted | ✅ |
| 3 | found-item-service (3003) — 143 assertions ; détail secret | ✅ |
| 4 | verification-service (3005) | ⏳ prochaine étape |
| 5 | notification-service (3006) | ⏳ |
| 6 | Interface unique via la gateway | ⏳ |
| 7 | Compose final, parcours complet, anciens tests, docs, clone propre, pull request | ⏳ |

Dernier commit poussé : `cc9d643` (phase 3) sur `integration`. Pile Docker : consul, mongo, mongo-matching,
rabbitmq, user, lost-item, found-item, matching, gateway.

Tests à garder verts : User Service (153, via 3000) ; Lost Item (126) et Found Item (143), via 3000, depuis la racine ;
collection Matching (172 assertions, sur 3004 et via 3000), sécurité gateway (dossiers 1–5 : 82 assertions, 429, 503),
collection Revue (58 assertions), scénarios RabbitMQ (`npm run simulate` : match, faible, doublon, invalide).

## Outils de test (hors Git)

Dossier `.outils/` (ignoré par `.git/info/exclude`, jamais commité) :
`pm.js` (générateur de collections Postman), `build-user.js`, `build-items.js lost|found`, `build-item-swagger.js lost|found`,
`lib.js` (appels gateway, publication RabbitMQ, files), `events-lost.js`, `events-found.js`, `events-deleted.js lost|found`,
`cleanup.js` (supprime les comptes `@test.tn` restés), `make-images.js`, `ui-test.js`, `swagger-test.js` (Edge, playwright-core).

## Reprendre ici : ce qui reste

**Phase 4 — verification-service (Yassine, 3005)** : même structure que lost-item-service (copier `config/`,
`messaging/outbox.js`, `OutboxMessage`, `identity.js`, `errorHandler.js`).
- VerificationRequest `{ matchId, lostItemId, foundItemId, requesterId, proof, status, decidedBy, decisionComment }`,
  VerificationStatus `{ requestId, from, to, by, comment }` (historique). Statuts : `EN_ATTENTE` → `APPROUVÉE` | `REFUSÉE`
  (commentaire obligatoire) ; `APPROUVÉE` → `RESTITUÉE`.
- À la création : appels HTTP (adresse trouvée par Consul) à matching-service `GET /api/matches/:id` (PROPOSÉ ou
  CONFIRMÉ, lostItemId / foundItemId) et lost-item-service `GET /api/lost-items/:id` (le demandeur = son auteur).
  Une seule demande active par correspondance.
- Publie par la boîte d'envoi `verification.approved`, `verification.rejected`, `verification.returned`.
- matching-service : ajouter dans `dispatch.js` `verification.approved` (→ CONFIRMÉ + rejet des concurrentes, rien si
  déjà CONFIRMÉ) et `verification.returned` (→ RESTITUÉ, en passant par CONFIRMÉ si besoin ; rien si déjà RESTITUÉ).
- Gateway : route `/api/verifications` en `private` + `requireRole('MODERATOR', 'ADMIN')` sur `PATCH /api/verifications/:id/status`.
- matching-service doit aussi publier `match.created` `{ matchId, lostItemId, foundItemId, category, score, lostUserId,
  foundUserId }` (userId lus dans les copies `Item`), pour la phase 5.

**Phase 5 — notification-service (3006)** : Notification `{ userId, type, title, message, link, read, readAt, key }`,
index unique `{ userId, key }` (idempotence). File `notification-service.events` ← `match.created`,
`verification.approved`, `verification.rejected`. Routes : liste (les siennes), `unread-count`, détail, `PATCH :id/read`,
`PATCH read-all`, `DELETE`. Gateway : `/api/notifications` en `private`.

**Phase 6 — interface** : servie par la gateway (dossier `gateway/public`), sans framework, style WinL9it (logo et
couleurs de `matching-service/public`) : connexion / inscription (token en sessionStorage), annonces + photos,
correspondances, demandes, notifications, administration selon le rôle. Tester dans Edge (playwright-core).

**Phase 7 — final** : compose complet (seul 3000 ouvert) ; test automatique du parcours complet (inscription →
restitution) ; relancer tous les tests ci-dessus ; sauvegarde (mongodump) puis nettoyage des `SIM-*` ; données de démo ;
README complet ; scénario de démo 5 min ; fiche de révision d'une page par membre (rôle, fichiers, 5 questions + réponses) ;
clone propre dans un dossier temporaire en suivant le README (arrêter la pile avant, sans `-v`) ;
pull request `integration` → `main` avec résumé et résultats, **sans fusionner**.
