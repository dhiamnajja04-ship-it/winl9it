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
| 4 | verification-service (3005) | ⏳ |
| 5 | notification-service (3006) | ⏳ |
| 6 | Interface unique via la gateway | ⏳ |
| 7 | Compose final, parcours complet, anciens tests, docs, clone propre, pull request | ⏳ |

Tests à garder verts : User Service (153, via 3000) ; Lost Item (126) et Found Item (143), via 3000, depuis la racine ; collection Matching (172 assertions, sur 3004 et via 3000), sécurité gateway
(dossiers 1–5 : 82 assertions, 429, 503), collection Revue (58 assertions), scénarios RabbitMQ (`npm run simulate`).
