<p align="center"><img src="public/logo-full.svg" alt="WinL9it — Matching Service" width="320" /></p>

# WinL9it — Matching Service

Microservice **Matching Service** du projet WinL9it (ESPRIT).
Responsable : **Dhia Eddine Mnajja**. Entités : **Match**, **MatchFeedback** et **Post**.

Le service gère les **correspondances** entre une annonce d'objet perdu (Lost Item Service)
et une annonce d'objet retrouvé (Found Item Service), avec un score calculé sur les
4 critères de la slide 4 :

| Critère | Poids |
|---|---|
| Catégorie | 30 % |
| Similarité des descriptions | 30 % |
| Proximité géographique | 20 % |
| Proximité des dates | 20 % |

## Ce que demande le prof → ce qui est fait

| Demande | Réalisation |
|---|---|
| Afficher l'interface d'ajout | Page web `http://localhost:3004` (formulaire d'ajout) + `POST /api/matches` |
| Rechercher par id | Champ « Rechercher par id » + `GET /api/matches/:id` |
| Supprimer | Bouton « Supprimer » + `DELETE /api/matches/:id` |
| Modifier | Bouton « Modifier » (le formulaire passe en mode modification) + `PUT /api/matches/:id` |

Le même CRUD existe pour la 2ᵉ entité : `/api/feedbacks`.

## Métier

### Entité 1 — Match

| Règle / fonctionnalité | Endpoint |
|---|---|
| **Cycle de vie** : `PROPOSÉ → CONFIRMÉ → RESTITUÉ`, ou `→ REJETÉ`. `REJETÉ` et `RESTITUÉ` sont finaux. Toute transition interdite → `409` (aussi via `PUT`) | `PATCH /api/matches/:id/status` |
| Une nouvelle correspondance commence toujours à `PROPOSÉ` | `POST /api/matches` |
| **Exclusivité** : confirmer une correspondance rejette automatiquement les autres propositions sur le même objet perdu ou retrouvé ; un objet déjà confirmé ou restitué ne peut ni être reconfirmé ailleurs, ni recevoir de nouvelle proposition (création, matching automatique, `PUT`, RabbitMQ) → `409` ; les objets d'une correspondance qui n'est plus `PROPOSÉ` ne peuvent plus être changés (`409`) | `PATCH /api/matches/:id/status` · `POST /api/matches` · `POST /auto` · `PUT /:id` |
| **Suggestions** : meilleures correspondances d'un objet perdu, triées par score, avec niveau de confiance `FORT` (≥ 80) / `MOYEN` (≥ 50) / `FAIBLE` | `GET /api/matches/suggestions/:lostItemId?limit=5` |
| **Tableau de bord** : total, score moyen, répartition par statut et par catégorie, taux de restitution | `GET /api/matches/stats` |
| **Matching automatique** : le serveur calcule les 4 critères à partir des 2 objets (catégorie identique, mots communs des descriptions, distance GPS en km, écart en jours) puis crée la correspondance. `?preview=true` = calcul sans enregistrer | `POST /api/matches/auto` |
| **Historique des statuts** : chaque changement (création, PATCH, PUT, rejets automatiques) est enregistré avec date et commentaire | `GET /api/matches/:id/history` |
| **Recherche, tri, pagination** : `q` (ids, notes), `sort` (`-score`, `score`, `-createdAt`, `createdAt`), `page`, `limit` (20 par défaut, 100 max) | `GET /api/matches` |

Calcul du matching automatique :

| Critère | Règle |
|---|---|
| Catégorie | 100 si identique, sinon 0 |
| Description | similarité des mots (coefficient de Dice), sans accents ni mots vides |
| Lieu | distance GPS (Haversine) : 100 − 5 points par km (0 au-delà de 20 km) |
| Date | 100 − 10 points par jour d'écart ; 0 si l'objet est « trouvé » avant d'être perdu |

Exemple (`postman/` → « Match — Nouvelles API ») : iPhone perdu / trouvé à 0,21 km et 1 jour d'écart
→ critères 100 / 91 / 99 / 90 → **score 95,1 (FORT)**.

### Entité 2 — MatchFeedback

| Règle / fonctionnalité | Endpoint |
|---|---|
| **Un seul avis** par utilisateur et par correspondance (`409` sinon) | `POST /api/feedbacks` |
| Pas d'avis sur une correspondance `REJETÉ` (`409`) | `POST /api/feedbacks` |
| **Rejet automatique** : dès 3 avis, si moins de 50 % sont positifs, la correspondance `PROPOSÉ` passe à `REJETÉ` (réponse : `matchStatus`, `stats`). Règle réévaluée aussi quand un avis est modifié ou supprimé | `POST` · `PUT` · `DELETE /api/feedbacks` |
| **Fiabilité d'une correspondance** : nb d'avis, précision, note moyenne, verdict `FIABLE` / `MITIGÉ` / `DOUTEUX` / `INSUFFISANT` | `GET /api/feedbacks/stats/:matchId` |
| **Précision globale du matching**, et par catégorie | `GET /api/feedbacks/stats` |

### Entité 3 — Post (publication)

Publication liée à une correspondance : `matchId`, `authorId`, `title`, `content`, `tags`,
`status` (`BROUILLON` → `PUBLIÉ` → `ARCHIVÉ`), `likes`, `views`, `publishedAt`, `archivedReason`,
`comments` (sous-documents : `authorId`, `content`, `createdAt`).
CRUD : `POST`, `GET`, `GET /:id`, `PUT /:id`, `DELETE /:id` sur `/api/posts` (filtres `matchId`, `status`, `authorId`, `tag`, `q`, pagination).

| Règle / fonctionnalité | Endpoint |
|---|---|
| Toute publication est créée en `BROUILLON` ; impossible sur une correspondance `REJETÉ` (`409`) | `POST /api/posts` |
| **Brouillon privé** : lisible seulement par son auteur, `MODERATOR` et `ADMIN` (`404` pour les autres, absent de leurs listes, même avec `?status=BROUILLON` ou `?q=`) | `GET /api/posts`, `GET /api/posts/:id`, `GET /api/posts/:id/comments` |
| **Publication réservée** aux correspondances `CONFIRMÉ` ou `RESTITUÉ` (`409` sinon) | `PATCH /api/posts/:id/publish` |
| **Archivage** ; une publication archivée ne peut plus être modifiée ni aimée (`409`) | `PATCH /api/posts/:id/archive` |
| **J'aime / je n'aime plus** (bascule, un seul j'aime par utilisateur, publications `PUBLIÉ` uniquement) | `POST /api/posts/:id/like` |
| **Vues** : consulter une publication publiée incrémente son compteur | `GET /api/posts/:id` |
| **Fil** des publications classées par popularité (j'aime × 3 + vues), avec leur correspondance | `GET /api/posts/feed` |
| **Génération automatique** du titre, du contenu et des tags à partir d'une correspondance (`?publish=true`) | `POST /api/posts/from-match/:matchId` |
| **Commentaires** : commenter une publication `PUBLIÉ` (anti-doublon), lister, supprimer (auteur du commentaire ou de la publication, `403` sinon) | `GET` · `POST /api/posts/:id/comments` · `DELETE /api/posts/:id/comments/:commentId?authorId=` |
| **Statistiques** : total, par statut, j'aime, commentaires, vues, top 3 | `GET /api/posts/stats` |
| **Archivage automatique** quand la correspondance est rejetée (manuellement, par concurrence ou par les avis) ; **suppression en cascade** avec la correspondance | — |

Dans l'interface web : tableau de bord en haut, carte **Matching automatique** (Calculer le score / Créer),
liste avec **recherche, tri et pagination**, et dans le détail d'une correspondance (Rechercher par id)
les boutons **Confirmer / Rejeter / Marquer restitué**, l'**historique des statuts**, la zone **Avis des utilisateurs**
et ses **Publications** (« Générer et publier », « Rédiger »). La section **Publications** affiche le fil
(j'aime, commentaires, vues), les brouillons et les archivées.

**Barre latérale « Services »** (onglet sur le bord gauche, le menu du haut est inchangé) : bascule vers
les pages des autres microservices de l'équipe, avec un indicateur en ligne / hors ligne.
Les adresses sont dans [`public/services.json`](public/services.json) (ports 3001 à 3005 par défaut,
à adapter si un membre utilise un autre port). Lien direct : `http://localhost:3004/?services`.

## Technologies (slide 8)

Node.js · Express.js · MongoDB (Mongoose) · Consul · RabbitMQ · Docker · Swagger / OpenAPI · Postman

## Environnement de travail

Prérequis : **Node.js 18+**, **MongoDB** lancé en local (port 27017), **Postman**.

```bash
cd matching-service
npm install
cp .env.example .env      # Windows : copy .env.example .env
npm run dev               # ou : npm start
```

`.env`
```
PORT=3004
MONGO_URI=mongodb://localhost:27017/winl9it_matching_db
CONSUL_HOST=127.0.0.1
CONSUL_PORT=8500
SERVICE_ADDRESS=127.0.0.1
RABBITMQ_USER=winl9it
RABBITMQ_PASS=<mot de passe généré, jamais commité>
MATCH_THRESHOLD=50
AI_MATCHING=off
AI_MIN_SIMILARITY=60
```

Le service construit l'adresse `amqp://RABBITMQ_USER:RABBITMQ_PASS@localhost:5672` (ou utilise `RABBITMQ_URL`
si elle est donnée). Le `docker-compose.yml` de ce dossier lit aussi `RABBITMQ_USER` / `RABBITMQ_PASS` dans ce fichier.

| URL | Rôle |
|---|---|
| http://localhost:3004 | Interface web (ajout, recherche, modification, suppression) |
| http://localhost:3004/api-docs | Documentation Swagger |
| http://localhost:3004/health | Health check |

## Consul (service de découverte)

Au démarrage, le service s'enregistre dans Consul sous le nom `matching-service` ; à l'arrêt
(Ctrl+C ou `docker compose down`), il se désenregistre. Consul appelle `/health` toutes les 10 s
(`200` si MongoDB répond, `503` sinon) ; une instance en panne depuis 1 minute est retirée du registre.

**Toutes les 30 s**, le service vérifie qu'il est toujours inscrit et se réinscrit s'il a disparu
(Consul redémarré, ou instance retirée après une longue panne de MongoDB). Si Consul est éteint,
le service fonctionne quand même et réessaie 30 s plus tard.

```bash
consul agent -dev         # terminal 1, puis http://localhost:8500
npm run dev               # terminal 2
```

| Variable | En local | En Docker |
|---|---|---|
| `CONSUL_HOST` | `127.0.0.1` | `consul` |
| `CONSUL_PORT` | `8500` | `8500` |
| `SERVICE_ADDRESS` | `127.0.0.1` | `hostname` (= hostname du conteneur, propre à chaque instance) |

> **Différence avec l'atelier (`SERVICE_ADDRESS=nom-du-service`)** : avec le nom du service, toutes les instances annoncent la même adresse, donc Consul vérifie « le service » et non chaque instance (une instance morte peut rester `passing`).
> Avec le hostname, chaque instance a sa propre adresse et son propre check : une instance en panne passe `critical` et la gateway ne lui envoie plus de requêtes.

## Docker

Arrêter d'abord `npm run dev` et `consul agent -dev` (ports 3004 et 8500 déjà utilisés).
Le fichier `.env` doit contenir `RABBITMQ_USER` et `RABBITMQ_PASS` (voir `.env.example`), sinon `docker compose` refuse de démarrer.
Tous les ports (3004, 27020, 8500, 5672, 15672) sont réservés au PC (`127.0.0.1`) : rien n'est joignable depuis le Wi-Fi.

```bash
docker compose up -d --build              # Consul + MongoDB + RabbitMQ + matching-service
docker compose ps
docker compose logs -f matching-service
docker compose down                       # arrêt, données conservées
```

La base Docker est séparée de la base locale : `mongodb://localhost:27020` dans MongoDB Compass.
Pour la remplir : `npm run seed`.

## Identité transmise par l'API Gateway

Derrière la gateway ([`../gateway/`](../gateway/)), l'utilisateur est celui du token JWT : la gateway envoie
l'en-tête `X-User-Id` (et supprime celui que le client aurait mis). Quand cet en-tête est présent, il
**remplace** les `userId` / `authorId` envoyés par le client — avis, publications, j'aime, commentaires
(y compris `?authorId=` pour supprimer un commentaire). Personne ne peut donc agir au nom d'un autre.
Sans cet en-tête (service seul sur le port 3004), rien ne change. Voir [`src/middlewares/gatewayIdentity.js`](src/middlewares/gatewayIdentity.js).

**Droits** (avec `X-User-Id` et `X-User-Role`, voir [`src/utils/permissions.js`](src/utils/permissions.js)) : modifier,
publier, archiver ou supprimer un **avis** ou une **publication** est réservé à son **auteur**, à `MODERATOR` et à
`ADMIN`, sinon `403`. Créer une correspondance à la main (`POST /api/matches`, `POST /auto`), la modifier, changer son statut ou la
supprimer est réservé à `MODERATOR` et `ADMIN` (les propositions normales viennent de RabbitMQ) : la gateway le vérifie, et le service le revérifie (`requireModerator`, dans `utils/permissions.js`).
Sans ces en-têtes (port 3004), aucun contrôle.

**Interface web** : bouton « Non connecté » en haut à droite pour coller un token quand l'interface est ouverte
via la gateway (http://localhost:3000). Sur le port 3004, il n'est pas nécessaire.

## RabbitMQ — correspondances automatiques

Quand le Lost Item Service publie un objet perdu, ou le Found Item Service un objet retrouvé, le Matching
Service reçoit un message et propose tout seul les correspondances.

```
Lost Item ──lost-item.created──┐                                ┌──► copie minimale (collection items)
                               ├──► exchange winl9it.events ──► file matching-service.items ──► comparaison (même catégorie, autre type)
Found Item ─found-item.created─┘        (topic, durable)          (durable, partagée)        └──► Match PROPOSÉ si score ≥ MATCH_THRESHOLD
```

### IA : comparer le sens des descriptions

« Portefeuille en cuir marron » et « Porte-monnaie brun » n'ont aucun mot commun. Avec l'IA, un petit modèle
multilingue transforme chaque description en une liste de nombres ; deux textes de sens proche donnent deux listes
proches (similarité cosinus). `descriptionScore` prend alors le meilleur entre les mots communs et le sens. Les autres
critères et les poids ne changent pas. Code : `src/utils/semantic.js`.

- **Éteinte par défaut** (`AI_MATCHING=off`) : mêmes règles qu'avant, rien n'est chargé.
- **Tout reste sur la machine** : aucune clé, aucune annonce envoyée. Le modèle est téléchargé une fois dans le volume
  `ia_modeles`, puis relu sans internet.
- **Modèle absent ou en erreur** : le service continue avec les mots communs ; `/health` affiche `"ia": "indisponible"`.
- **L'IA propose, le modérateur décide** : elle ne confirme et n'approuve jamais rien.

```bash
# à la racine du projet, une seule fois, avec internet :
docker compose run --rm --no-deps matching-service npm run ia:telecharger
# mesure sur 10 paires (5 vraies, 5 fausses) : ancien score, sens, nouveau score, minimum conseillé
docker compose run --rm --no-deps matching-service npm run ia:mesure
# puis dans .env : AI_MATCHING=on et AI_MIN_SIMILARITY=<valeur conseillée>, et : docker compose up -d matching-service
```

Bibliothèque `@huggingface/transformers` 4.4.0 (licence Apache 2.0), modèle `Xenova/paraphrase-multilingual-MiniLM-L12-v2`.

### Format des messages (pour Feres — Lost Item Service, et Aymen — Found Item Service)

| | |
|---|---|
| Exchange | `winl9it.events`, type **topic**, **durable** |
| Clé de routage | `lost-item.created` (objet perdu publié) · `found-item.created` (objet retrouvé publié) |
| Message | JSON UTF-8, **persistant** (`persistent: true`), `contentType: application/json` |

```json
{
  "id": "LOST-42",
  "category": "Électronique",
  "description": "iPhone 14 noir avec coque rouge",
  "location": { "lat": 36.8992, "lng": 10.1894 },
  "date": "2026-12-20",
  "userId": "USER-001"
}
```

| Champ | Règle |
|---|---|
| `id` | texte obligatoire : l'id de l'objet dans **votre** service (repris dans `lostItemId` / `foundItemId`) |
| `category` | une de : `Accessoires`, `Clés`, `Électronique`, `Documents`, `Vêtements`, `Portefeuille`, `Autre` |
| `description` | texte obligatoire, 2000 caractères max (sert à la similarité des descriptions) |
| `location` | `{ "lat": -90…90, "lng": -180…180 }` (nombres) : lieu de la perte ou de la découverte |
| `date` | date ISO (`2026-12-20` ou `2026-12-20T14:30:00Z`) : date de la perte ou de la découverte |
| `userId` | id de l'utilisateur (User Service) qui publie l'annonce |

Publier depuis votre service (Node.js, `npm install amqplib`) — ne créez **pas** de file, chaque service
consommateur crée la sienne :

```js
const amqp = require('amqplib');
const connection = await amqp.connect(process.env.RABBITMQ_URL); // Docker : amqp://<utilisateur>:<mot de passe>@rabbitmq:5672
const channel = await connection.createConfirmChannel();
await channel.assertExchange('winl9it.events', 'topic', { durable: true });
channel.publish('winl9it.events', 'lost-item.created', Buffer.from(JSON.stringify(item)),
  { persistent: true, contentType: 'application/json' });
await channel.waitForConfirms(); // RabbitMQ a bien reçu le message
```

### Annonce supprimée (`lost-item.deleted` / `found-item.deleted`)

Message `{ id }` : la copie de l'annonce est supprimée (elle ne sera plus comparée) et ses propositions `PROPOSÉ`
sont rejetées (« Rejet automatique : annonce supprimée ») ; une correspondance confirmée ou restituée ne change pas.
L'aiguillage clé → traitement est dans [src/messaging/dispatch.js](src/messaging/dispatch.js).

### Demande de restitution (`verification.approved` / `verification.returned`)

Publiés par le Verification Service ([src/messaging/verificationEvents.js](src/messaging/verificationEvents.js)), avec les
**mêmes règles** que les routes HTTP ([src/utils/matchStatus.js](src/utils/matchStatus.js)) :
`approved` → `CONFIRMÉ` (propositions concurrentes rejetées) ; `returned` → `RESTITUÉ` (en passant par `CONFIRMÉ` si le
message « approuvé » n'est pas encore arrivé). Reçu deux fois, ou correspondance rejetée : rien ne change.

### Correspondance trouvée (`match.created`, publié)

À chaque nouvelle correspondance (RabbitMQ, `POST /api/matches`, `POST /api/matches/auto`), le service publie
`{ matchId, lostItemId, foundItemId, category, score, lostUserId, foundUserId }` pour le Notification Service. Les auteurs
sont lus dans les copies reçues (`Item`) ; si aucun n'est connu, rien n'est publié. Envoi par une **boîte d'envoi**
([src/messaging/outbox.js](src/messaging/outbox.js)) : si RabbitMQ est éteint, le message part à son retour
(`/health` affiche `messagesEnAttente`).

### Ce que fait le Matching Service

| Règle | Comment |
|---|---|
| **Copie minimale** de chaque objet | collection `items` (`type` LOST / FOUND + champs du message) ; on ne lit jamais la base des autres services |
| **Comparaison** | avec les objets de l'**autre type** et de la **même catégorie**, avec le calcul existant (`computeCriteria` + `computeScore`, comme `POST /api/matches/auto`) |
| **Création** | correspondance `PROPOSÉ` si score ≥ `MATCH_THRESHOLD` (50) **et au moins un mot commun** dans les descriptions (la catégorie, toujours identique ici, donne 30 points : sans cette règle, deux objets sans rapport mais proches dans le temps et l'espace dépassaient 50), historique « Création automatique (RabbitMQ, …) » ; pas de proposition sur un objet déjà confirmé ailleurs |
| **IA active** | un sens assez proche remplace le mot commun (voir « IA » plus bas) ; éteinte ou en panne, la règle du mot commun reste |
| **Message reçu deux fois** | aucun doublon : index unique sur la copie (`type` + `itemId`) et sur la paire (`lostItemId` + `foundItemId`) |
| **Message invalide** | déposé dans la file `matching-service.items.errors` avec la raison (en-tête `x-error`), sans bloquer les suivants |
| **Accusé de réception** | `ack` seulement après le traitement : si une instance s'arrête avant, RabbitMQ redonne le message |
| **MongoDB coupé** | message remis dans la file 5 s plus tard (pas perdu) |
| **RabbitMQ éteint** | le service continue (API, `/health` à 200) et se reconnecte seul toutes les 5 s ; `/health` affiche `"rabbitmq": "DOWN"` pour information |
| **Plusieurs instances** | la file est partagée : chaque message est traité par une seule instance (`prefetch 1`) |

Interface web de RabbitMQ : http://localhost:15672 (identifiants `RABBITMQ_USER` / `RABBITMQ_PASS` du `.env`) :
files, messages en attente, file d'erreurs (onglet *Queues* → *Get messages*).

**Changer le mot de passe RabbitMQ** : `RABBITMQ_DEFAULT_PASS` ne sert qu'à la première création du volume.
Ensuite, sans rien supprimer (files et messages conservés) : mettre le nouveau mot de passe dans les `.env`, puis
`docker compose exec rabbitmq rabbitmqctl change_password winl9it` (le mot de passe est demandé), puis
`docker compose up -d` pour que matching-service reparte avec le nouveau.

### Simuler Lost Item et Found Item (en attendant Feres et Aymen)

```bash
npm run simulate               # une paire qui correspond (score élevé) → 1 correspondance PROPOSÉ
npm run simulate -- faible     # même catégorie mais loin et différents → aucune correspondance
npm run simulate -- doublon    # chaque message envoyé deux fois → aucun doublon
npm run simulate -- invalide   # 3 messages invalides (file d'erreurs) puis une paire valide
npm run simulate -- lot 10     # 10 paires d'objets différents (test avec plusieurs instances)
```

Chaque lancement utilise des ids uniques (`SIM-<lot>-L` / `SIM-<lot>-F`) : `GET /api/matches?q=SIM-<lot>`.
Les objets restent en base : un objet identique publié de nouveau correspond aussi aux anciens (c'est normal).

## Données de démonstration et vérification de la base

```bash
npm run seed -- --reset   # (serveur démarré) charge 16 correspondances DEMO-* et 16 avis via l'API
npm run check-db          # vérifie l'intégrité des données directement dans MongoDB
```

- `seed` passe par l'API : toutes les règles métier s'appliquent (score automatique, confirmations
  qui rejettent les propositions concurrentes, restitutions, rejet automatique par les avis, historique).
  `--reset` supprime d'abord uniquement les anciennes correspondances `DEMO-*` (et leurs avis).
- `check-db` contrôle : index uniques, score = moyenne pondérée des critères, statuts valides,
  historique cohérent avec le cycle de vie, exclusivité des objets confirmés, aucun avis orphelin
  ni en double, règle du rejet automatique, agrégations.

## Tests avec Postman

1. Postman → **Import** → les 2 fichiers du dossier `postman/` :
   - `WinL9it-Matching-Service.postman_collection.json`
   - `WinL9it-Local.postman_environment.json`
2. En haut à droite, choisir l'environnement **WinL9it - Local**.
3. Lancer les requêtes dans l'ordre (ou **Run collection**).
   La requête « Ajouter » enregistre automatiquement l'id créé dans `{{matchId}}`,
   réutilisé par Rechercher / Modifier / Supprimer.

**À travers la gateway** (`baseUrl=http://localhost:3000`) : un script au niveau de la collection ajoute le
token de l'utilisateur de chaque requête (tokens créés par `npm run token -- --postman` dans `gateway/`).
Sans ces tokens, il ne fait rien : la collection fonctionne toujours telle quelle sur le port 3004.
Commandes : voir [gateway/README.md](../gateway/README.md#tester).

### Endpoints

| Méthode | URL | Action |
|---|---|---|
| POST | `/api/matches` | Ajouter une correspondance à la main (**MODERATOR, ADMIN**) |
| GET | `/api/matches` | Lister (filtres `status`, `category`, `minScore` · recherche `q` · `sort` · `page`, `limit`) |
| GET | `/api/matches/:id` | Rechercher par id |
| PUT | `/api/matches/:id` | Modifier (score recalculé) (**MODERATOR, ADMIN**) |
| DELETE | `/api/matches/:id` | Supprimer (+ ses feedbacks) (**MODERATOR, ADMIN**) |
| POST / GET / GET :id / PUT / DELETE | `/api/feedbacks` | CRUD MatchFeedback |
| POST | `/api/matches/auto` | Métier — matching automatique (`?preview=true` : aperçu) (**MODERATOR, ADMIN**) |
| PATCH | `/api/matches/:id/status` | Métier — changer le statut (`comment` optionnel) (**MODERATOR, ADMIN**) |
| GET | `/api/matches/:id/history` | Métier — historique des statuts |
| GET | `/api/matches/suggestions/:lostItemId` | Métier — suggestions |
| GET | `/api/matches/stats` | Métier — tableau de bord |
| GET | `/api/feedbacks/stats` | Métier — précision globale |
| GET | `/api/feedbacks/stats/:matchId` | Métier — fiabilité d'une correspondance |
| POST / GET / GET :id / PUT / DELETE | `/api/posts` | CRUD Post |
| PATCH | `/api/posts/:id/publish` · `/api/posts/:id/archive` | Métier — publier / archiver |
| POST | `/api/posts/:id/like` | Métier — j'aime |
| GET | `/api/posts/feed` · `/api/posts/stats` | Métier — fil, statistiques |
| POST | `/api/posts/from-match/:matchId` | Métier — génération automatique |
| GET / POST · DELETE | `/api/posts/:id/comments` · `/api/posts/:id/comments/:commentId` | Métier — commentaires |

La collection Postman contient 9 dossiers (Health, CRUD Match, CRUD MatchFeedback,
Match — Métier, MatchFeedback — Métier, Match — Nouvelles API, Post (Entité 3), Post — Métier,
Post — Commentaires) : **107 requêtes, 172 assertions**.

Une deuxième collection, `postman/WinL9it-Matching-Service-Revue.postman_collection.json`, teste les corrections
de la revue de code (**68 requêtes, 103 assertions**) : paramètres d'URL refusés (`?status[$ne]=…` → 400), JSON
mal formé (400) et corps trop gros (413), rejet automatique après modification ou suppression d'un avis, objets
d'une correspondance confirmée non modifiables, aucune proposition sur un objet déjà confirmé, rôle vérifié aussi
par le service (un USER : `403` sur PUT, PATCH /status, DELETE), création réservée (un USER : `403` sur
`POST /api/matches` et `POST /auto`, même en aperçu), brouillons privés (un visiteur ou un autre USER : `404`
et rien dans les listes ; l'auteur et un MODERATOR les voient). Même environnement,
sur 3004 ou via la gateway :

```bash
npx newman run postman/WinL9it-Matching-Service-Revue.postman_collection.json -e postman/WinL9it-Local.postman_environment.json
npx newman run postman/WinL9it-Matching-Service-Revue.postman_collection.json -e postman/WinL9it-Local.postman_environment.json --env-var baseUrl=http://localhost:3000 -g ../gateway/postman/tokens.postman_globals.json
```

Exemple de corps pour l'ajout :
```json
{
  "lostItemId": "LOST-001",
  "foundItemId": "FOUND-001",
  "category": "Accessoires",
  "criteria": { "categoryScore": 100, "descriptionScore": 85, "locationScore": 90, "dateScore": 75 },
  "notes": "Sac à dos noir Eastpak — bibliothèque universitaire"
}
```
→ score = 100×0,3 + 85×0,3 + 90×0,2 + 75×0,2 = **88,5**

Codes d'erreur : `400` données, id, paramètre d'URL ou JSON invalides · `404` introuvable · `409` doublon ou règle
métier non respectée · `413` corps trop gros (100 Ko max) · `503` base MongoDB injoignable (réponse en 5 s au maximum).
Derrière la gateway, en plus : `401` token absent, invalide ou expiré · `403` droit insuffisant (rôle, ou pas
l'auteur de l'avis / de la publication) · `429` trop de requêtes.

## Structure

```
matching-service/
├── public/index.html          # Interface web CRUD
├── Dockerfile · .dockerignore · docker-compose.yml
├── postman/                   # Collection + environnement Postman
├── scripts/                   # seed, check-db, simulate-items (messages RabbitMQ de test)
└── src/
    ├── server.js              # Démarrage + connexion MongoDB
    ├── app.js                 # Express, routes, Swagger
    ├── config/db.js
    ├── config/consul.js       # Enregistrement dans Consul
    ├── config/rabbitmq.js     # Connexion RabbitMQ, file, ack, file d'erreurs, reconnexion
    ├── messaging/itemEvents.js # Messages lost/found-item.created → copie + correspondances
    ├── models/                # Match, MatchFeedback, Post, Item (copie minimale)
    ├── controllers/           # CRUD + métier
    ├── routes/
    ├── middlewares/           # Validation d'id, gestion des erreurs
    ├── utils/scoring.js       # Calcul du score + niveau de confiance
    ├── utils/similarity.js    # Matching automatique (texte, distance GPS, dates)
    ├── utils/workflow.js      # Cycle de vie (transitions autorisées)
    ├── utils/postSync.js      # Archivage des publications d'une correspondance rejetée
    └── docs/swagger.json
```
