# WinL9it — API Gateway

Point d'entrée **unique** de WinL9it (port **3000**). Responsable : **Dhia Eddine Mnajja**.
Le client n'appelle qu'une adresse ; la gateway contrôle la requête (limite, JWT, rôle), trouve
le bon microservice grâce à **Consul** et lui transmet la requête. **Aucune adresse de service n'est écrite en dur.**

```
Client ──► Gateway :3000 ──(1) instances saines de « matching-service » ?──► Consul :8500
                       ◄──(2) [6a0ad578598e:3004, f42dfd4f3738:3004] ───────┘
                       ──(3) requête transmise à l'une d'elles (chacune son tour) ──► matching-service
```

## Fonctionnement

Chaque requête traverse, dans l'ordre ([`src/app.js`](src/app.js)) :

1. **Journal** : une ligne par requête (date, IP, méthode, URL, code, durée, instance).
2. **Limite de requêtes** par IP → `429`.
3. **Route connue ?** ([`src/routes.js`](src/routes.js)) : `/api/auth` → `user-service`, `/api/matches` → `matching-service`…, sinon `404`.
4. **JWT**, selon l'accès de la route : `public` (sans token), `read` (lecture publique, écriture avec token) ou
   `private` (token même pour lire) → `401` ; rôle → `403`.
5. **Consul** : instances **saines** du service, une à tour de rôle (round-robin) → `503` s'il n'y en a aucune.
6. **Proxy** : la requête est transmise telle quelle (méthode, en-têtes, corps) → `502` si l'instance ne répond pas.

| Situation | Réponse |
|---|---|
| Plus de `RATE_LIMIT_MAX` requêtes par fenêtre, pour une même IP | **429** (+ `Retry-After`) |
| Plus de `LOGIN_LIMIT_MAX` connexions **ratées** (`POST /api/auth/login`) par fenêtre, pour une même IP | **429**, même avec le bon mot de passe, jusqu'à la fin de la fenêtre |
| Chemin contenant `//`, `\` ou `%5C` (le proxy les change en `/` : la règle des rôles serait contournée) | **400** |
| Route inconnue | **404** |
| Écriture sans token, token invalide, expiré, ou sans `exp` | **401** |
| Lecture d'une route `private` (`/api/users`, `/api/roles`) sans token valide | **401** |
| `POST /api/matches`, `POST /api/matches/auto`, ou `PUT`, `PATCH …/status`, `DELETE` sur `/api/matches/:id`, par un `USER` | **403** (gateway, et revérifié par le service) |
| `PATCH /api/verifications/:id/status` (décider d'une demande) par un `USER` | **403** (gateway) |
| Modifier, publier, archiver ou supprimer l'avis / la publication d'un autre `USER` | **403** (matching-service) |
| Aucune instance saine, ou Consul injoignable | **503** |
| Instance choisie mais injoignable (tuée brutalement) | **502** |

**Pourquoi pas de `express.json()` ?** La gateway ne lit pas le corps des requêtes : elle le transmet.
S'il était lu avant le proxy, il n'y aurait plus rien à envoyer et les POST / PUT resteraient bloqués.

## Sécurité

**JWT (HS256)** — contenu `{ sub, role, exp }`, rôles `USER`, `MODERATOR`, `ADMIN`.

- Accès par route ([`src/routes.js`](src/routes.js)) :

  | Accès | Routes | Règle |
  |---|---|---|
  | `public` | `/api/auth` (inscription, connexion) | aucun token |
  | `read` | `/api/lost-items`, `/api/found-items`, `/api/matches`, `/api/feedbacks`, `/api/posts` | `GET` public (avec un token : vérifié, et l'utilisateur est transmis) ; `POST`, `PUT`, `PATCH`, `DELETE` : `Authorization: Bearer <token>` |
  | `private` | `/api/users`, `/api/roles`, `/api/verifications`, `/api/notifications` | token obligatoire, même pour lire |

- Correspondances : modifier (`PUT /api/matches/:id`, qui peut aussi changer le statut), changer le statut
  (`PATCH /api/matches/:id/status`) ou supprimer (`DELETE /api/matches/:id`) : réservé à `MODERATOR` et `ADMIN`.
- Avis et publications : modifier, publier, archiver ou supprimer est réservé à l'**auteur**, à `MODERATOR` et à
  `ADMIN`. La gateway ne connaît pas l'auteur : c'est matching-service qui vérifie, avec `X-User-Id` et `X-User-Role`.
- Seul l'algorithme `HS256` est accepté (un token « `alg: none` » est refusé) ; un token sans `exp` est refusé.
- `JWT_SECRET` est lu dans `.env` (jamais commité, jamais copié dans l'image Docker). **Sans secret, ou avec
  moins de 32 caractères, la gateway refuse de démarrer.** Le User Service signe les tokens avec le même secret
  (en Docker, il lit aussi `gateway/.env`).

**Identité** — la gateway **supprime** les en-têtes `X-User-Id` et `X-User-Role` envoyés par le client, puis
les écrit à partir du token vérifié. Un visiteur sans token (lecture `GET` d'une route `read`) reçoit
`X-User-Role: ANONYMOUS` : matching-service sait ainsi que la requête vient de la gateway et lui cache les
brouillons (sur 3004 seul, sans aucun en-tête, il n'y a pas de contrôle). matching-service remplace alors les `userId` / `authorId` envoyés par le
client par `X-User-Id` : personne ne peut donner un avis, publier, aimer ou commenter au nom d'un autre,
ni supprimer le commentaire d'un autre.

**Limite de requêtes** — `RATE_LIMIT_MAX` requêtes par fenêtre de `RATE_LIMIT_WINDOW_S` secondes et par IP
(500 / 60 s par défaut, assez pour newman). L'IP est celle de la connexion : un faux `X-Forwarded-For` ne change rien.

**Connexions ratées** — `POST /api/auth/login` a sa propre limite : `LOGIN_LIMIT_MAX` connexions **ratées** (réponse
400 ou plus) par fenêtre de `LOGIN_LIMIT_WINDOW_S` secondes et par IP (10 / 900 s = 15 min par défaut), puis `429`.
Les connexions réussies ne comptent pas : on freine celui qui devine des mots de passe. Compteurs en mémoire :
`docker compose restart gateway` les remet à zéro.

**Journal** — exemple :

```
2026-12-22T18:02:47.609Z  172.18.0.1  GET  /api/matches?limit=2  200  34ms  f31a70e7f4fc:3004
2026-12-22T18:02:47.768Z  172.18.0.1  POST  /api/feedbacks  401  1ms  -
2026-12-22T18:02:54.909Z  172.18.0.1  GET  /api/matches?limit=1  502  5012ms  f31a70e7f4fc:3004  EAI_AGAIN
```

Le token n'est jamais écrit (un `token=` dans l'URL est masqué par `***`).

### Tokens de test (sans passer par la connexion)

```bash
cd gateway
npm install                  # une fois : les dépendances du script (dotenv, jsonwebtoken)
npm run token                # un token par rôle : USER (USER-001), MODERATOR (MOD-001), ADMIN (ADMIN-001), valables 2 h
npm run token -- --expired   # les mêmes, déjà expirés
npm run token -- --postman   # postman/tokens.postman_globals.json pour newman (jamais commité)
```

## Interface unique (http://localhost:3000)

La gateway sert elle-même l'interface de WinL9it ([public/](public/)) : HTML, CSS et JavaScript **sans framework**
(modules ES), au style WinL9it (logo, couleurs, mode sombre). Elle n'appelle que la gateway (`/api/...`).

| Page | Pour qui | Ce qu'on y fait |
|---|---|---|
| Accueil, Objets perdus, Objets retrouvés | tout le monde | dernières annonces, recherche, filtres, pagination, détail + photos |
| Connexion / Inscription | visiteur | plus besoin de coller un token : celui du User Service est gardé dans `sessionStorage` (cet onglet) |
| Publier, Mes annonces | connecté | annonce perdue ou retrouvée (détail secret), lieu GPS, photos ; archiver, fermer, supprimer |
| Correspondances | connecté | celles de ses annonces (score, 4 critères, historique, avis 👍 / 👎) ; **demander la restitution** |
| Mes demandes / Modération | connecté / MOD, ADMIN | suivre ses demandes ; le modérateur voit la preuve **à côté du détail secret**, approuve, refuse, « objet remis » |
| Notifications 🔔 | connecté | badge des non lues, lu / non lu, tout lire |
| Administration | ADMIN | utilisateurs (rôle, compte actif, suppression) et rôles |
| Documentation des API | tout le monde | Swagger de chaque service, à travers la gateway |

Le rôle lu dans le token ne sert qu'à afficher le bon menu : **ce sont la gateway et les services qui décident**.
Sécurité de l'affichage : toutes les valeurs insérées dans la page sont échappées (fonction `html` de
[public/js/ui.js](public/js/ui.js)) — un titre contenant du HTML s'affiche comme du texte.

**Documentation** : `/docs/<nom>/` → `/api-docs/` du service (`users`, `lost-items`, `found-items`, `matches`,
`verifications`, `notifications`) ; `/api-docs` redirige vers celle du Matching Service. L'ancienne interface du
Matching Service reste disponible sur son propre port (http://localhost:3004, compose du service seul).

## Ajouter un service

Une ligne dans [`src/routes.js`](src/routes.js) (des exemples sont en commentaire pour chaque membre) :

```js
{ prefix: '/api/lost-items', service: 'lost-item-service', access: 'read' },
```

Le service doit s'inscrire dans Consul **sous ce nom**, avec un check `/health`.

## Lancer

**Avec Docker** (à la racine du dépôt) : Consul + MongoDB + RabbitMQ + matching-service + gateway.

```bash
copy .env.example .env                      # identifiants RabbitMQ (RABBITMQ_PASS à remplir)
copy gateway\.env.example gateway\.env      # puis remplir JWT_SECRET (commande dans le fichier)
docker compose up -d --build
docker compose up -d --scale matching-service=2   # deux instances de matching-service
docker compose logs -f gateway                    # le journal
docker compose exec matching-service npm run seed # données de démonstration (directement sur le service)
docker compose down                               # arrêt, données conservées
```

Seule la gateway (port 3000) est ouverte au réseau : comme matching-service n'a pas de port fixe,
on peut en lancer plusieurs, et on ne peut pas contourner la sécurité en appelant le service directement.
Consul (8500), MongoDB (27020) et RabbitMQ (5672, 15672) sont réservés au PC (`127.0.0.1`).
Le token ne quitte pas la gateway : l'en-tête `Authorization` est retiré avant le proxy, le service reçoit
seulement l'identité vérifiée (`X-User-Id`, `X-User-Role`).

**En local** (Consul et les services lancés sur le PC, adresses `127.0.0.1`) : `npm install`, `.env` comme ci-dessus, `npm run dev`.

## Tester

```bash
cd gateway
npm install                  # une fois
npm run token -- --postman

# Sécurité : 200, 400, 401, 403, 404, identité, droits de l'auteur, chemins avec %5C, brouillon caché au visiteur (70 requêtes, 99 assertions)
npx newman run postman/WinL9it-Gateway-Securite.postman_collection.json -g postman/tokens.postman_globals.json --folder "1. Lecture publique et routes" --folder "2. JWT — 401" --folder "3. Rôles — 403" --folder "4. Identité (X-User-Id)" --folder "5. Avis et publications : auteur, MODERATOR, ADMIN" --folder "8. Chemins avec « %5C » — 400"

# Chemins avec « \ » : newman remplace lui-même « \ » par « / », ce test-là est écrit en Node (7 vérifications)
node ../tests/securite/antislash.test.js

# 429 : relancer la gateway avec RATE_LIMIT_MAX=5 dans gateway/.env (docker compose up -d gateway), puis
npx newman run postman/WinL9it-Gateway-Securite.postman_collection.json -g postman/tokens.postman_globals.json --folder "6. Limite de requêtes (429) — RATE_LIMIT_MAX bas"

# Connexions ratées : juste après docker compose restart gateway (10 ratées → 401, la 11e → 429) ; ensuite, relancer
# la gateway (l'IP reste bloquée 15 min pour la connexion)
npx newman run postman/WinL9it-Gateway-Securite.postman_collection.json -g postman/tokens.postman_globals.json --folder "9. Connexions ratées (429) — juste après docker compose restart gateway"

# 503 : docker compose stop matching-service, puis
npx newman run postman/WinL9it-Gateway-Securite.postman_collection.json -g postman/tokens.postman_globals.json --folder "7. Service arrêté (503) — matching-service arrêté"

# Toute la collection du Matching Service à travers la gateway (un token par utilisateur des tests)
cd ../matching-service
npx newman run postman/WinL9it-Matching-Service.postman_collection.json -e postman/WinL9it-Local.postman_environment.json --env-var baseUrl=http://localhost:3000 -g ../gateway/postman/tokens.postman_globals.json

# Corrections de la revue de code (n° 2, 3, 4, 7, 11) à travers la gateway
npx newman run postman/WinL9it-Matching-Service-Revue.postman_collection.json -e postman/WinL9it-Local.postman_environment.json --env-var baseUrl=http://localhost:3000 -g ../gateway/postman/tokens.postman_globals.json
```

**Limite connue** : après un `docker kill`, Consul met jusqu'à 10 s (intervalle du check) à voir
que l'instance est morte ; pendant ce temps, les requêtes qui lui sont envoyées reçoivent un 502.
Docker relance ensuite l'instance tout seul (`restart: unless-stopped`).
Un arrêt propre (`docker compose stop`) donne tout de suite un 503, car l'instance se désinscrit (et reste arrêtée).
Autres limites : [README racine → Limites connues](../README.md#limites-connues).

## Variables (`.env`)

| Variable | En local | En Docker |
|---|---|---|
| `PORT` | `3000` | `3000` |
| `CONSUL_HOST` | `127.0.0.1` | `consul` |
| `CONSUL_PORT` | `8500` | `8500` |
| `JWT_SECRET` | 32 caractères minimum | idem (lu dans `gateway/.env`) |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_WINDOW_S` | `500` / `60` | idem |
| `LOGIN_LIMIT_MAX` / `LOGIN_LIMIT_WINDOW_S` | `10` / `900` (connexions ratées) | idem |

## Structure

```
gateway/
├── Dockerfile · .dockerignore · .env.example
├── public/                     # Interface unique (index.html, css/, js/api.js · ui.js · icons.js · photo.js · main.js · pages/, dont stats.js et messages.js)
├── scripts/token.js            # Tokens de test (un par rôle)
├── postman/                    # Tests de sécurité (200, 400, 401, 403, 404, 429, 503, identité)
└── src/
    ├── server.js               # Démarrage (refus sans JWT_SECRET) + arrêt propre
    ├── app.js                  # Ordre des contrôles, proxy, 404 / 502 / 503
    ├── routes.js               # Table des routes (préfixe → service Consul, accès) + documentation /docs/<nom>/
    ├── config/consul.js        # Instances saines + round-robin
    └── middlewares/
        ├── logger.js           # Une ligne par requête
        ├── rateLimit.js        # 429 par IP
        └── auth.js             # JWT (401), rôles (403), en-têtes d'identité
```
