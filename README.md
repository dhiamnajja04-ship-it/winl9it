# WinL9it

Plateforme intelligente pour les objets perdus et retrouvés — projet ESPRIT.
Architecture microservices : Node.js · Express · MongoDB · RabbitMQ · Docker · Swagger.

| Membre | Microservice | Branche |
|---|---|---|
| Adem Nekaies | User Service | `integration` |
| Feres Ajili | Lost Item Service | `integration` |
| Aymen Manai | Found Item Service | `integration` |
| Dhia Mnajja | Matching Service | `matching-service` |
| Yassine Ghali | Vérification Service | `integration` |

## Organisation du dépôt

- Chaque membre travaille **dans son propre dossier** (ex. `matching-service/`) et sur **sa propre branche**.
- `main` contient la version commune : on y fusionne une branche quand le service est terminé et testé.
- Ne jamais modifier le dossier d'un autre membre, ne jamais faire `git push --force`.
- Chaque service a son propre `README.md`, sa propre base MongoDB et son propre port.
- Ne pas committer `node_modules/` ni `.env` (déjà dans `.gitignore`) : fournir un `.env.example`.

## Prérequis communs

- **Node.js 18+** et npm
- **MongoDB** en local sur `localhost:27017` (service Windows « MongoDB »)
- **Docker Desktop** pour la pile complète (Consul, MongoDB, RabbitMQ, services, gateway)
- **Postman** (ou `npx newman`) pour les tests

---

## Matching Service — Dhia Mnajja

Dossier : [`matching-service/`](matching-service/) · Branche : `matching-service` · Port : **3004**
· Base : `winl9it_matching_db` · Détails complets : [matching-service/README.md](matching-service/README.md)

Rôle : gérer les **correspondances** entre un objet perdu (Lost Item Service) et un objet
retrouvé (Found Item Service). Les objets sont référencés par leur id (`lostItemId`,
`foundItemId`) : le service ne lit pas les bases des autres.

**Entités**

| Entité | CRUD | Métier |
|---|---|---|
| **Match** | `/api/matches` (POST, GET, GET :id, PUT, DELETE) — liste avec recherche `q`, tri `sort`, pagination `page`/`limit` | Score sur 4 critères (catégorie 30 %, description 30 %, lieu 20 %, date 20 %) · **matching automatique** (`POST /auto` : le serveur calcule les critères depuis les descriptions, la distance GPS et les dates) · cycle de vie `PROPOSÉ → CONFIRMÉ → RESTITUÉ` / `REJETÉ` (`PATCH /:id/status`) · **historique des statuts** (`/:id/history`) · confirmer rejette les propositions concurrentes · suggestions par objet perdu · tableau de bord (`/stats`) |
| **MatchFeedback** | `/api/feedbacks` (POST, GET, GET :id, PUT, DELETE) | 1 avis par utilisateur et par correspondance · rejet automatique si ≥ 3 avis et < 50 % positifs · fiabilité d'une correspondance (`/stats/:matchId`) · précision globale (`/stats`) |
| **Post** | `/api/posts` (POST, GET, GET :id, PUT, DELETE) — filtres `matchId`, `status`, `tag`, recherche `q`, pagination | Publication d'une correspondance · cycle `BROUILLON → PUBLIÉ → ARCHIVÉ` (`PATCH /:id/publish`, `/:id/archive`) · publication réservée aux correspondances confirmées / restituées · j'aime (`POST /:id/like`), **commentaires** (`/:id/comments`) et vues · fil par popularité (`/feed`) · **génération automatique** depuis une correspondance (`POST /from-match/:matchId`) · statistiques (`/stats`) · archivage automatique si la correspondance est rejetée |

**Lancer**

```bash
cd matching-service
npm install
copy .env.example .env     # PORT=3004, MONGO_URI=mongodb://localhost:27017/winl9it_matching_db
npm run dev
```

| URL | Rôle |
|---|---|
| http://localhost:3004 | Interface web (ajout, recherche par id, modification, suppression, matching automatique, liste paginée, historique, tableau de bord, avis, publications) |
| http://localhost:3004/api-docs | Swagger |
| http://localhost:3004/health | Health check |

**Tester** — collection et environnement dans `matching-service/postman/` (environnement « WinL9it - Local ») :

```bash
npx newman run postman/WinL9it-Matching-Service.postman_collection.json -e postman/WinL9it-Local.postman_environment.json
```

→ 107 requêtes, 172 assertions (CRUD + métier des 3 entités).

L'interface a une barre latérale « Services » qui mène aux pages des autres membres : les adresses
sont dans `matching-service/public/services.json` (User 3001, Lost Item 3002, Found Item 3003,
Matching 3004, Vérification 3005). **Prévenez Dhia si votre service utilise un autre port.**

**Pour les autres services** : le Matching Service attend les ids d'objets fournis par
Lost Item Service et Found Item Service, et un `userId` du User Service pour les avis, les auteurs
de publications et les j'aime.

### API Gateway et pile Docker complète

Dossier : [`gateway/`](gateway/) · Port : **3000** · Détails : [gateway/README.md](gateway/README.md)

Point d'entrée unique : la gateway demande à **Consul** les instances saines de chaque service
(aucune adresse en dur) et répartit les requêtes entre elles. `404` route inconnue · `503` aucune
instance saine · `502` instance injoignable. Routes actuelles : `/api/auth` (public), `/api/users`, `/api/roles`
(token même pour lire) → `user-service` ; `/api/lost-items` → `lost-item-service` ; `/api/found-items` → `found-item-service` ; `/api/verifications` et `/api/notifications` (token même pour lire) → `verification-service`, `notification-service` ; `/api/matches`, `/api/feedbacks`,
`/api/posts` → `matching-service`. Une lecture publique envoyée **avec** un token le fait vérifier et transmet l'utilisateur.

**Interface unique** : http://localhost:3000 — connexion, annonces et photos, correspondances, demandes et modération,
notifications, administration selon le rôle ; documentation de chaque API sur `/docs/<service>/` (détails : [gateway/README.md](gateway/README.md#interface-unique-httplocalhost3000)).

**Sécurité** : une ligne de journal par requête · limite par IP (`429`) · JWT HS256 : lecture (`GET`)
publique, écriture avec token (`401` sinon) · rôles `USER` / `MODERATOR` / `ADMIN` (`403`) : modifier, changer
le statut ou supprimer une correspondance est réservé à `MODERATOR` / `ADMIN` ; un avis ou une publication, à son
auteur, `MODERATOR` ou `ADMIN` · la gateway transmet l'utilisateur du token aux services dans `X-User-Id` et
`X-User-Role` · interface unique sur http://localhost:3000 (connexion par email et mot de passe).

```bash
copy .env.example .env                            # identifiants RabbitMQ : remplir RABBITMQ_PASS (sinon refus de démarrer)
copy gateway\.env.example gateway\.env            # puis remplir JWT_SECRET (sans secret, la gateway ne démarre pas)
docker compose up -d --build                      # à la racine : Consul + MongoDB + RabbitMQ + matching-service + gateway
docker compose up -d --scale matching-service=2   # deux instances
```

Seul le port **3000** (gateway) est ouvert au réseau. MongoDB (27020), Consul (8500) et RabbitMQ (5672, 15672)
sont réservés au PC (`127.0.0.1`) : MongoDB n'a pas de mot de passe et Consul pas d'ACL. Les conteneurs
redémarrent seuls s'ils s'arrêtent (`restart: unless-stopped`), sauf après un `docker compose stop`.

**Pour brancher votre service sur la gateway** : inscrivez-le dans Consul (nom du service + check
`/health`), puis donnez à Dhia le préfixe d'URL et le nom Consul à ajouter dans `gateway/src/routes.js`.
Derrière la gateway, lisez l'utilisateur dans les en-têtes `X-User-Id` et `X-User-Role` (jamais dans le corps).

**User Service (Adem)** : les tokens doivent être signés en **HS256** avec le même `JWT_SECRET` que la
gateway, contenu `{ sub: <id utilisateur>, role: "USER" | "MODERATOR" | "ADMIN", exp: <date d'expiration> }`.
En attendant : `npm run token` dans `gateway/` crée un token de test par rôle.

### RabbitMQ — messages « objet publié » (pour Feres et Aymen)

Quand un objet perdu ou retrouvé est publié, votre service envoie un message ; le Matching Service garde une
copie minimale de l'objet et crée tout seul les correspondances `PROPOSÉ` (score ≥ 50).
Interface web de RabbitMQ : http://localhost:15672 (identifiants `RABBITMQ_USER` / `RABBITMQ_PASS` du `.env`).

| | |
|---|---|
| Exchange | `winl9it.events`, type **topic**, **durable** |
| Clé de routage | **Lost Item Service (Feres)** : `lost-item.created` · **Found Item Service (Aymen)** : `found-item.created` |
| Message | JSON, persistant (`persistent: true`) |

```json
{ "id": "LOST-42", "category": "Électronique", "description": "iPhone 14 noir avec coque rouge",
  "location": { "lat": 36.8992, "lng": 10.1894 }, "date": "2026-12-20", "userId": "USER-001" }
```

`category` : `Accessoires`, `Clés`, `Électronique`, `Documents`, `Vêtements`, `Portefeuille` ou `Autre` ·
`date` au format ISO · `userId` = auteur de l'annonce. Un message invalide est mis de côté dans la file
`matching-service.items.errors` avec la raison. Règles de chaque champ et code d'envoi (Node.js) :
[matching-service/README.md → RabbitMQ](matching-service/README.md#rabbitmq--correspondances-automatiques).
En attendant vos services : `npm run simulate` dans `matching-service/`.

### Limites connues

Points relevés à la revue de code et non corrigés pour la remise :

| Limite | Où | Piste |
|---|---|---|
| Deux confirmations envoyées **au même instant** sur deux propositions du même objet peuvent toutes deux réussir (le contrôle d'exclusivité et l'enregistrement ne sont pas atomiques) | `matching-service/src/controllers/match.controller.js` (`checkStatusChange`) | index unique partiel ou transaction MongoDB |
| 2 vulnérabilités **critiques** signalées par `npm audit` dans le driver `mongodb` (mongoose 8) ; le projet n'utilise ni `mongodb+srv://` ni OIDC | `matching-service/package.json` | passer à mongoose 9 (version majeure) et relancer tous les tests |
| Sous Docker Desktop, toutes les requêtes arrivent avec la même IP (`172.18.0.1`) : la « limite par IP » est en pratique commune à tous les clients | `gateway/src/middlewares/rateLimit.js` | limiter par utilisateur du token ; `trust proxy` derrière un proxy connu |
| JWT sans durée de vie maximale ni émetteur (`iss`) vérifié : un token valable 100 ans est accepté | `gateway/src/middlewares/auth.js` | refuser `exp` à plus de 12 h, vérifier `iss` (à convenir avec Adem) |
| Les en-têtes `X-User-*` du client ne sont supprimés que sur les routes `/api/...` (sans effet aujourd'hui : l'interface ne sert que des fichiers statiques) | `gateway/src/app.js` | les supprimer pour toutes les requêtes |
| Informations internes visibles : `X-Powered-By: Express`, `X-Instance` (hostname du conteneur), message d'erreur Consul renvoyé au client | `gateway/src/app.js`, `matching-service/src/app.js` | `app.disable('x-powered-by')`, messages génériques |
| Les conteneurs tournent en `root` | les deux `Dockerfile` | `USER node` avant `CMD` |
| Quelques exports jamais utilisés (`tokenize`, `WEIGHTS`, `parseMessage`, `ROLES`…) | `utils/`, `messaging/`, `auth.js` | les retirer, ou les garder pour de futurs tests unitaires |
| L'ancien mot de passe RabbitMQ (`winl9it`) reste dans l'**historique** Git : il a été changé, il ne fonctionne plus | historique Git | aucun (pas de réécriture de l'historique) |
| Après un `docker kill`, Docker relance l'instance (`restart: unless-stopped`) : les 502 durent jusqu'à ce que Consul la revoie saine | `docker-compose.yml` | — |
| `npm run dev` pendant que la pile Docker tourne : l'instance locale se branche sur la même file RabbitMQ et traite des messages avec la base locale | `matching-service/.env` | arrêter la pile Docker, ou mettre `RABBITMQ_URL=amqp://localhost:5699` dans `.env` |

### Notification Service (partagé)

Dossier : [`notification-service/`](notification-service/) · Port : **3006** · Base : `winl9it_notification_db` · Détails : [notification-service/README.md](notification-service/README.md)

Notifications créées **uniquement** à partir des événements RabbitMQ : `match.created` (« Correspondance trouvée », aux deux
auteurs), `verification.approved` / `verification.rejected` (au demandeur). Chacun ne voit que les siennes (même un ADMIN),
lues / non lues, pas d'e-mail ; un message reçu deux fois ne crée qu'une notification (index unique `userId` + `key`).
Le Matching Service publie `match.created` par une boîte d'envoi, comme les autres services.
Tests (via la gateway) : `npx newman run notification-service/postman/WinL9it-Notification-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json` → **75 assertions**.

---

## User Service — Adem Nekaies

Dossier : [`user-service/`](user-service/) · Port : **3001** · Base : `winl9it_user_db` · Détails : [user-service/README.md](user-service/README.md)

Rôle : inscription, connexion, profil ; l'ADMIN gère les utilisateurs et les rôles. Le service **signe les tokens JWT**
(HS256, `{ sub, role, exp }`, 2 h) avec le même `JWT_SECRET` que la gateway.

| Entité | CRUD | Métier |
|---|---|---|
| **User** | `/api/users` (ADMIN) · `/api/users/me` (profil) | Mot de passe haché (bcrypt), jamais renvoyé · inscription = toujours `USER` · compte désactivé → `403` · un ADMIN ne peut ni se supprimer ni changer son propre rôle |
| **Role** | `/api/roles` (lecture : connecté ; écriture : ADMIN) | Niveau `USER` / `MODERATOR` / `ADMIN` (c'est lui qui va dans le token) · rôles système protégés · rôle utilisé non supprimable |

Premier ADMIN : `docker compose exec user-service npm run create-admin -- <email> <motDePasse> "Nom"`.
Tests (via la gateway) : `npx newman run user-service/postman/WinL9it-User-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json` → **153 assertions**.

---

## Lost Item Service — Feres Ajili

Dossier : [`lost-item-service/`](lost-item-service/) · Port : **3002** · Base : `winl9it_lost_db` · Détails : [lost-item-service/README.md](lost-item-service/README.md)

Rôle : les annonces d'objets perdus et leurs photos ; chaque nouvelle annonce part au Matching Service par RabbitMQ.

| Entité | CRUD | Métier |
|---|---|---|
| **LostItem** | `/api/lost-items` (lecture publique) | Recherche `q`, filtres (catégorie, statut, auteur, dates), tri, pagination · `/mine` · statut `OUVERTE` ⇄ `ARCHIVÉE`, → `FERMÉE` · modifier : auteur, MODERATOR, ADMIN · publie `lost-item.created` / `lost-item.deleted` (boîte d'envoi : rien n'est perdu si RabbitMQ est éteint) · `verification.returned` ferme l'annonce |
| **LostItemMedia** | `/api/lost-items/:id/media` | JPEG / PNG vérifiés dans le contenu, 2 Mo (`413`), 5 par annonce, autre type `415` |

Tests (via la gateway, depuis la racine) : `npx newman run lost-item-service/postman/WinL9it-Lost-Item-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json` → **126 assertions**.

---

## Found Item Service — Aymen Manai

Dossier : [`found-item-service/`](found-item-service/) · Port : **3003** · Base : `winl9it_found_db` · Détails : [found-item-service/README.md](found-item-service/README.md)

Rôle : les annonces d'objets retrouvés, leurs photos et leur **détail secret** ; même API que le Lost Item Service.

| Entité | CRUD | Métier |
|---|---|---|
| **FoundItem** | `/api/found-items` (lecture publique) | Comme LostItem + `secretDetail` obligatoire : visible seulement par l'auteur, MODERATOR, ADMIN ; jamais dans les listes, la recherche ni l'événement · publie `found-item.created` / `found-item.deleted` · `verification.returned` ferme l'annonce |
| **FoundItemMedia** | `/api/found-items/:id/media` | JPEG / PNG, 2 Mo, 5 par annonce |

Tests (via la gateway, depuis la racine) : `npx newman run found-item-service/postman/WinL9it-Found-Item-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json` → **143 assertions**.

---

## Vérification Service — Yassine Ghali

Dossier : [`verification-service/`](verification-service/) · Port : **3005** · Base : `winl9it_verification_db` · Détails : [verification-service/README.md](verification-service/README.md)

Rôle : rendre l'objet à la bonne personne. Le propriétaire demande la restitution avec une preuve ; un MODERATOR ou un
ADMIN la compare au détail secret, puis approuve ou refuse ; la décision part par RabbitMQ.

| Entité | CRUD | Métier |
|---|---|---|
| **VerificationRequest** | `/api/verifications` (token même pour lire) | Demandeur = auteur de l'objet perdu (vérifié en appelant matching et lost-item, adresses Consul) · une seule demande active par correspondance (index unique partiel) · `EN_ATTENTE` → `APPROUVÉE` / `REFUSÉE` → `RESTITUÉE` · jamais sa propre demande · publie `verification.approved` (→ `CONFIRMÉ`), `.rejected`, `.returned` (→ `RESTITUÉ`, annonces `FERMÉE`) |
| **VerificationStatus** | `/api/verifications/:id/history` | Historique : qui, quand, pourquoi |

Tests (via la gateway) : `npx newman run verification-service/postman/WinL9it-Verification-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json` → **115 assertions**.
