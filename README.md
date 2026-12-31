# WinL9it

Plateforme pour les **objets perdus et retrouvés** — projet ESPRIT.
Architecture microservices : Node.js · Express · MongoDB · RabbitMQ · Consul · Docker · Swagger · Postman.

Vous avez perdu un objet ? Vous en avez trouvé un ? Publiez une annonce : WinL9it compare automatiquement les objets
perdus et retrouvés, prévient les deux personnes, puis un modérateur vérifie le vrai propriétaire (grâce à un
**détail secret** que seul celui-ci connaît) avant la restitution.

## Équipe et services

| Membre | Service | Dossier | Branche | Port | Base MongoDB | Entités | Fiche de révision |
|---|---|---|---|---|---|---|---|
| Adem Nekaies | User Service | [`user-service/`](user-service/) | `user-service` | 3001 | `winl9it_user_db` | User, Role | [adem](docs/fiches/adem-user-service.md) |
| Feres Ajili | Lost Item Service | [`lost-item-service/`](lost-item-service/) | `lost-item-service` | 3002 | `winl9it_lost_db` | LostItem, LostItemMedia | [feres](docs/fiches/feres-lost-item-service.md) |
| Aymen Manai | Found Item Service | [`found-item-service/`](found-item-service/) | `found-item-service` | 3003 | `winl9it_found_db` | FoundItem, FoundItemMedia | [aymen](docs/fiches/aymen-found-item-service.md) |
| Dhia Mnajja | Matching Service + API Gateway | [`matching-service/`](matching-service/), [`gateway/`](gateway/) | `matching-service` | 3004, **3000** | `winl9it_matching_db` | Match, MatchFeedback, Post | [dhia](docs/fiches/dhia-matching-gateway.md) |
| Yassine Ghali | Verification Service | [`verification-service/`](verification-service/) | `verification-service` | 3005 | `winl9it_verification_db` | VerificationRequest, VerificationStatus, ReturnMessage, Presence | [yassine](docs/fiches/yassine-verification-service.md) |
| (partagé) | Notification Service | [`notification-service/`](notification-service/) | `integration` | 3006 | `winl9it_notification_db` | Notification | [commune](docs/fiches/commun-architecture.md) |

Documents : [contrats entre services](docs/CONTRATS.md) (routes, champs, rôles, événements) ·
[scénario de démo (5 min)](docs/DEMO.md) · [fiches de révision](docs/fiches/) · [tests](tests/README.md).

## Architecture

```
   Navigateur (interface unique) · Postman
                  │  http://localhost:3000 — seul port ouvert au réseau
                  ▼
   ┌──────────── API Gateway (3000) ────────────┐   « où est le service ? »
   │ journal · 429 · JWT 401 · rôles 403 ·       │ ─────────────────────────► Consul (8500)
   │ X-User-Id / X-User-Role                     │   instances saines
   └─────────────────────┬───────────────────────┘
                         │ HTTP, vers une instance saine
      ┌────────┬─────────┼─────────┬─────────────┬──────────────┐
      ▼        ▼         ▼         ▼             ▼              ▼
    user    lost-item found-item matching   verification  notification
    3001      3002      3003      3004         3005           3006
      │        │         │         │             │              │
      │   MongoDB « mongo » : une base par service (matching : son conteneur « mongo-matching »)
      │        │         │         │             │              │
      │        └─────────┴─── RabbitMQ « winl9it.events » ──────┘
      │                   (annonces publiées, correspondances, décisions)
```

- **Une base par service** : aucun service ne lit la base d'un autre. Les objets sont référencés par leur id.
- **Consul** : chaque service s'inscrit lui-même (check `/health` toutes les 10 s). La gateway, et le Verification
  Service pour ses appels HTTP, demandent à Consul où se trouvent les instances **saines** : aucune adresse en dur.
- **Synchrone (HTTP)** pour lire et vérifier ; **asynchrone (RabbitMQ)** pour prévenir les autres services.
- **Boîte d'envoi (outbox)** : chaque message est d'abord enregistré en base, puis envoyé ; si RabbitMQ est éteint,
  l'action réussit quand même et le message part à son retour. **Idempotence** : un message reçu deux fois n'a pas de
  double effet.

| Événement | Publié par | Effet |
|---|---|---|
| `lost-item.created` / `found-item.created` | Lost / Found Item | le Matching Service compare et crée les correspondances `PROPOSÉ` (score ≥ 50 et au moins un mot commun) |
| `lost-item.deleted` / `found-item.deleted` | Lost / Found Item | le Matching Service oublie l'annonce et rejette ses propositions |
| `match.created` | Matching | notification « Correspondance trouvée » aux deux auteurs |
| `verification.approved` | Verification | correspondance `CONFIRMÉ` ; notification « Demande approuvée » |
| `verification.rejected` | Verification | notification « Demande refusée » (avec la raison) |
| `verification.returned` | Verification | correspondance `RESTITUÉ` ; les deux annonces `FERMÉE` |

## Démarrer (depuis zéro)

**Prérequis** : [Docker Desktop](https://www.docker.com/products/docker-desktop/) lancé, [Node.js 18+](https://nodejs.org) et Git.

```bash
git clone https://github.com/dhiamnajja04-ship-it/winl9it.git
cd winl9it

# 1. Les deux fichiers de secrets (jamais commités)
copy .env.example .env                    # puis RABBITMQ_PASS=<mot de passe>
copy gateway\.env.example gateway\.env    # puis JWT_SECRET=<secret de 32 caractères ou plus>
#    Pour générer un mot de passe ou un secret :
#    node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
#    (Linux / macOS / Git Bash : cp au lieu de copy)

# 2. Toute la pile : Consul, 2 MongoDB, RabbitMQ, 6 services, gateway (premier lancement : quelques minutes)
docker compose up -d --build
docker compose ps                         # 11 conteneurs « running »

# 3. Données de démonstration (comptes, annonces avec photos, correspondances, demandes)
node demo/seed-demo.js                    # mot de passe des comptes affiché à la fin (et dans demo/comptes-demo.txt)
```

Puis ouvrir **http://localhost:3000** et se connecter avec un compte de démonstration (par exemple
`amira@demo.winl9it.tn`, ou `moderatrice@demo.winl9it.tn` pour la modération).

| Adresse | Rôle |
|---|---|
| http://localhost:3000 | **Interface unique** (connexion, annonces, correspondances, demandes, notifications, administration) |
| http://localhost:3000/health | État de la gateway et nombre d'instances saines par service |
| http://localhost:3000/docs/users/ (… `lost-items`, `found-items`, `matches`, `verifications`, `notifications`) | Swagger de chaque service |
| http://localhost:8500 | Consul (depuis le PC seulement) |
| http://localhost:15672 | RabbitMQ (depuis le PC seulement ; identifiants du `.env`) |

**Seul le port 3000 est ouvert au réseau.** Consul (8500), les deux MongoDB (27020, 27021) et RabbitMQ (5672, 15672)
sont réservés au PC (`127.0.0.1`) ; les services n'ont aucun port publié : on ne peut pas contourner la gateway.

```bash
docker compose up -d --scale matching-service=2   # deux instances : la gateway répartit, RabbitMQ partage la file
docker compose logs -f gateway                    # une ligne de journal par requête
docker compose stop                               # arrêt, données conservées (jamais « down -v »)
```

**Premier ADMIN** (sans le script de démo) : `docker compose exec user-service npm run create-admin -- <email> <motDePasse> "Nom"`.
Une inscription crée toujours un `USER`.

**Un service seul, sans Docker** (développement) : dans son dossier, `npm install`, `copy .env.example .env` (le
remplir), `npm run dev` ; Consul et RabbitMQ doivent tourner (par exemple ceux de la pile Docker).

## Tests

Toutes les collections Postman passent **par la gateway** (comme l'interface) ; elles créent leurs propres données de
test et les suppriment à la fin. Détails et commandes : [tests/README.md](tests/README.md).

```bash
cd gateway && npm install && npm run token -- --postman && cd ..   # tokens de test (2 h)
cd tests && npm install && npm run all              # toutes les collections, tableau des résultats
npm run interface                                   # le parcours complet dans Microsoft Edge
```

| Test | Assertions |
|---|---|
| User Service | 161 |
| Lost Item Service | 126 |
| Found Item Service | 143 |
| Verification Service | 153 |
| Rendez-vous et discussion | 72 |
| Notification Service | 75 |
| Matching Service (via 3000, et sur 3004 seul) | 172 |
| Corrections de la revue de code (via 3000, et sur 3004 seul) | 103 |
| Sécurité de la gateway (dossiers 1 à 5, 8) · 429 · connexions ratées (429) · 503 | 99 · 3 · 21 · 4 |
| Chemins avec « \ » (script Node) | 7 |
| **Parcours complet** (inscription → restitution) | 58 |
| Interface dans Edge | 26 vérifications |
| Interface sans navigateur (`node --test tests/controle/interface.test.js`) | 6 tests |

## Travailler sur son service (chaque membre)

| Membre | Dossier | Branche | Port | Base MongoDB | Entités |
|---|---|---|---|---|---|
| Adem Nekaies | `user-service/` | `user-service` | 3001 | `winl9it_user_db` | User, Role |
| Feres Ajili | `lost-item-service/` | `lost-item-service` | 3002 | `winl9it_lost_db` | LostItem, LostItemMedia |
| Aymen Manai | `found-item-service/` | `found-item-service` | 3003 | `winl9it_found_db` | FoundItem, FoundItemMedia |
| Dhia Mnajja | `matching-service/`, `gateway/` | `matching-service` | 3004, 3000 | `winl9it_matching_db` | Match, MatchFeedback, Post |
| Yassine Ghali | `verification-service/` | `verification-service` | 3005 | `winl9it_verification_db` | VerificationRequest, VerificationStatus, ReturnMessage, Presence |

**Lancer** (à la racine, la pile tourne déjà : voir « Démarrer ») : reconstruire seulement son service après une modification.

```bash
docker compose up -d --build user-service          # ou lost-item-service, found-item-service, matching-service,
                                                   #    verification-service, notification-service, gateway
docker compose logs -f user-service                # ses journaux
```

**Tester** (à la racine, la pile lancée) : d'abord les tokens de test (valables 2 h), puis la collection de son service.

```bash
cd gateway && npm install && npm run token -- --postman && cd ..
cd tests && npm install && cd ..                   # une fois : newman et playwright-core

# Adem
npx newman run user-service/postman/WinL9it-User-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
# Feres
npx newman run lost-item-service/postman/WinL9it-Lost-Item-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
# Aymen
npx newman run found-item-service/postman/WinL9it-Found-Item-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
# Dhia (Matching, puis la gateway : voir gateway/README.md pour les dossiers 429, 503, connexions ratées)
npx newman run matching-service/postman/WinL9it-Matching-Service.postman_collection.json -e matching-service/postman/WinL9it-Local.postman_environment.json --env-var baseUrl=http://localhost:3000 -g gateway/postman/tokens.postman_globals.json
# Yassine (demandes, puis rendez-vous et discussion)
npx newman run verification-service/postman/WinL9it-Verification-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
npx newman run verification-service/postman/WinL9it-Discussion.postman_collection.json -g gateway/postman/tokens.postman_globals.json

# Tout, avant une pull request :
cd tests && npm run all && npm run interface && cd .. && node --test tests/controle/interface.test.js
```

⚠️ La collection User fait 7 connexions ratées exprès, et la gateway bloque après 10 en 15 minutes : pour la relancer
tout de suite, `docker compose restart gateway`.

## User Service — Adem Nekaies

Port **3001** · Base `winl9it_user_db` · Détails : [user-service/README.md](user-service/README.md)

Inscription, connexion, profil ; l'ADMIN gère les utilisateurs et les rôles. Le service **signe les tokens JWT**
(HS256, `{ sub, role, exp }`, 2 h) avec le même `JWT_SECRET` que la gateway.

| Entité | CRUD | Métier |
|---|---|---|
| **User** | `/api/users` (ADMIN) · `/api/users/me` (profil) · `/api/auth/register`, `/api/auth/login` (publics) | Mot de passe haché (bcrypt), jamais renvoyé · inscription = toujours `USER` · compte désactivé → `403` · un ADMIN ne peut ni se supprimer, ni se désactiver, ni changer son propre rôle |
| **Role** | `/api/roles` (lecture : connecté ; écriture : ADMIN) | Niveau `USER` / `MODERATOR` / `ADMIN` (c'est lui qui va dans le token) · rôles système protégés · rôle utilisé non supprimable |

## Lost Item Service — Feres Ajili

Port **3002** · Base `winl9it_lost_db` · Détails : [lost-item-service/README.md](lost-item-service/README.md)

Les annonces d'objets perdus et leurs photos ; chaque nouvelle annonce part au Matching Service par RabbitMQ.

| Entité | CRUD | Métier |
|---|---|---|
| **LostItem** | `/api/lost-items` (lecture publique) | Recherche `q`, filtres (catégorie, statut, auteur, dates), tri, pagination · `/mine` · statut `OUVERTE` ⇄ `ARCHIVÉE`, → `FERMÉE` · modifier : auteur, MODERATOR, ADMIN · publie `lost-item.created` / `lost-item.deleted` (boîte d'envoi) · `verification.returned` ferme l'annonce |
| **LostItemMedia** | `/api/lost-items/:id/media` | JPEG / PNG vérifiés dans le contenu, 2 Mo (`413`), 5 par annonce, autre type `415` |

## Found Item Service — Aymen Manai

Port **3003** · Base `winl9it_found_db` · Détails : [found-item-service/README.md](found-item-service/README.md)

Les annonces d'objets retrouvés, leurs photos et leur **détail secret** ; même API que le Lost Item Service.

| Entité | CRUD | Métier |
|---|---|---|
| **FoundItem** | `/api/found-items` (lecture publique) | Comme LostItem + `secretDetail` obligatoire : visible seulement par l'auteur, MODERATOR, ADMIN ; jamais dans les listes, la recherche ni l'événement · publie `found-item.created` / `found-item.deleted` · `verification.returned` ferme l'annonce |
| **FoundItemMedia** | `/api/found-items/:id/media` | JPEG / PNG, 2 Mo, 5 par annonce |

## Matching Service — Dhia Mnajja

Port **3004** · Base `winl9it_matching_db` (conteneur `mongo-matching`) · Détails : [matching-service/README.md](matching-service/README.md)

Les **correspondances** entre un objet perdu et un objet retrouvé, calculées automatiquement à chaque annonce reçue.

| Entité | CRUD | Métier |
|---|---|---|
| **Match** | `/api/matches` — recherche `q`, tri, pagination | Score sur 4 critères (catégorie 30 %, description 30 %, lieu 20 %, date 20 %) · **correspondances automatiques** (RabbitMQ : score ≥ 50 et au moins un mot commun) et `POST /auto` (MODERATOR, ADMIN) · cycle `PROPOSÉ → CONFIRMÉ → RESTITUÉ` / `REJETÉ` · historique · un objet dans une seule correspondance confirmée (les concurrentes sont rejetées) · publie `match.created` · reçoit `verification.approved` / `.returned` |
| **MatchFeedback** | `/api/feedbacks` | 1 avis par utilisateur et par correspondance · rejet automatique si ≥ 3 avis et < 50 % positifs · fiabilité, précision globale |
| **Post** | `/api/posts` | Publication d'une correspondance confirmée · `BROUILLON → PUBLIÉ → ARCHIVÉ` · j'aime, commentaires, vues, fil par popularité |

Son interface d'origine reste disponible quand il est lancé seul (http://localhost:3004 : `docker compose -f
matching-service/docker-compose.yml up -d`, pile principale arrêtée). `npm run simulate` publie des annonces de test.

## Verification Service — Yassine Ghali

Port **3005** · Base `winl9it_verification_db` · Détails : [verification-service/README.md](verification-service/README.md)

Rendre l'objet à la bonne personne : le propriétaire demande la restitution avec une preuve ; un MODERATOR ou un ADMIN
la compare au détail secret, puis approuve ou refuse ; la décision part par RabbitMQ.

| Entité | CRUD | Métier |
|---|---|---|
| **VerificationRequest** | `/api/verifications` (token même pour lire) | Demandeur = auteur de l'objet perdu (vérifié en appelant matching et lost-item, adresses Consul ; `503` s'ils sont indisponibles) · une seule demande active par correspondance (index unique partiel) · `EN_ATTENTE` → `APPROUVÉE` / `REFUSÉE` (raison) → `RESTITUÉE` · jamais sa propre demande · deux décisions simultanées : une seule passe |
| **VerificationStatus** | `/api/verifications/:id/history` | Historique : qui, quand, pourquoi |
| **ReturnMessage** | `/api/verifications/:id/messages` | Un message de la discussion (1 à 500 caractères), lu ou non lu |
| **Presence** | `/api/verifications/presence` | Dernière connexion d'une personne (« en ligne » = vue il y a moins de 45 s) |

### Rendez-vous et discussion

Quand un modérateur **approuve** une demande, il fixe un **rendez-vous de remise** ; le propriétaire et la personne qui
a trouvé l'objet peuvent alors **discuter** dans le site, sans échanger leur téléphone ni leur e-mail.

| Méthode | Route | Qui | Ce que ça fait |
|---|---|---|---|
| PATCH | `/api/verifications/:id/status` | MODERATOR, ADMIN | `APPROUVÉE` avec `{ returnPlace, returnAt }` : lieu (3 à 100 caractères) et date à venir, avec fuseau, les deux ensemble (`400` sinon). Facultatifs pour l'API, obligatoires dans l'interface |
| POST | `/api/verifications/presence` | connecté | « Je suis là » : met à jour sa dernière connexion, renvoie `{ unread }` (messages non lus) |
| GET | `/api/verifications/conversations` | connecté | Ses conversations : rendez-vous, dernier message, « en ligne » |
| GET | `/api/verifications/:id/messages` | le propriétaire et la personne qui a trouvé l'objet ; MODERATOR, ADMIN en lecture | La conversation et ses 200 derniers messages |
| POST | `/api/verifications/:id/messages` | le propriétaire et la personne qui a trouvé l'objet **seulement** | Écrire `{ text }` (1 à 500 caractères) |
| PATCH | `/api/verifications/:id/messages/read` | les deux mêmes personnes | Marquer lus les messages reçus |

- **Qui** : le propriétaire = le demandeur (`requesterId`) ; la personne qui a trouvé l'objet (`finderId`) = l'auteur de
  l'annonce retrouvée, demandé au Found Item Service. Une autre personne : `403` ; MODERATOR et ADMIN lisent mais
  n'écrivent jamais (`403`).
- **Quand** : fermée avant l'approbation (`409`, sinon un faux propriétaire pourrait demander le détail secret),
  ouverte quand la demande est `APPROUVÉE`, en lecture seule après `RESTITUÉE` (`409` pour écrire).
- Les messages montrent un rôle (« Propriétaire », « Personne qui a trouvé l'objet »), jamais un nom, un e-mail ou un téléphone.
- **Notifications** (par RabbitMQ, `verification.approved`) : « Demande approuvée » avec le rendez-vous au propriétaire,
  « Remise de l'objet » (lieu et date) à la personne qui a trouvé l'objet.
- **Interface** : le rendez-vous s'affiche dans « Demandes » (`#/demandes`) ; la discussion est dans « Messages »
  (`#/messages`), qui redemande les nouveaux messages toutes les 3 s (pas de WebSocket).
- Test : [`verification-service/postman/WinL9it-Discussion.postman_collection.json`](verification-service/postman/WinL9it-Discussion.postman_collection.json) (72 assertions).

## Notification Service (partagé)

Port **3006** · Base `winl9it_notification_db` · Détails : [notification-service/README.md](notification-service/README.md)

Notifications créées **uniquement** à partir des événements RabbitMQ (`match.created`, `verification.approved`,
`verification.rejected`). Chacun ne voit que les siennes (même un ADMIN), lues / non lues, pas d'e-mail ; un message
reçu deux fois ne crée qu'une notification (index unique `userId` + `key`).

## API Gateway — Dhia Mnajja

Port **3000** · Détails : [gateway/README.md](gateway/README.md)

Point d'entrée unique et **interface unique**. Pour chaque requête : journal → limite par IP (`429` ; à la connexion, 10 échecs par 15 min) → route connue
(`404` sinon) → JWT selon l'accès de la route → rôle (`403`) → instance saine trouvée dans Consul (`503` sinon) →
transmission (`502` si l'instance ne répond pas).

| Accès | Routes |
|---|---|
| public | `/api/auth` (inscription, connexion) |
| lecture publique, écriture avec token | `/api/lost-items`, `/api/found-items`, `/api/matches`, `/api/feedbacks`, `/api/posts` |
| token obligatoire, même pour lire | `/api/users`, `/api/roles`, `/api/verifications`, `/api/notifications` |

La gateway supprime les en-têtes `X-User-Id` / `X-User-Role` envoyés par le client et les écrit à partir du token
vérifié : les services lisent l'utilisateur là, jamais dans le corps de la requête. L'en-tête `Authorization` n'est pas
transmis. Décider d'une correspondance (`PUT`, `PATCH …/status`, `DELETE`) ou d'une demande (`PATCH …/status`) : `MODERATOR`, `ADMIN`.

## Limites connues

Points connus, non corrigés pour la remise :

| Limite | Où | Piste |
|---|---|---|
| Les limites `429` (requêtes, connexions ratées) comptent **par IP et en mémoire** : derrière Docker Desktop, tous les clients du PC ont la même IP ; chaque instance de la gateway a ses compteurs, remis à zéro à son redémarrage | `gateway/src/middlewares/rateLimit.js` | stockage partagé (Redis) et `trust proxy` derrière un vrai proxy |
| Deux confirmations **au même instant** sur deux propositions du même objet peuvent toutes deux réussir (contrôle d'exclusivité et enregistrement non atomiques) | `matching-service/src/utils/matchStatus.js` | index unique partiel, comme pour les demandes de restitution |
| Écrire l'annonce puis le message de la boîte d'envoi : deux écritures, sans transaction (MongoDB seul, sans « replica set ») ; une panne exactement entre les deux perd l'événement | services avec une boîte d'envoi | transaction MongoDB (replica set) |
| Avec plusieurs instances, un même message de la boîte d'envoi peut partir deux fois | `messaging/outbox.js` | sans conséquence : tous les consommateurs sont idempotents |
| Modifier une annonce ne met pas à jour la copie gardée par le Matching Service (seules la création et la suppression sont publiées) | lost / found-item-service | publier `…updated` |
| Supprimer un compte ne supprime pas ses annonces, demandes ni notifications | user-service | événement `user.deleted` |
| 2 vulnérabilités **critiques** signalées par `npm audit` dans le driver `mongodb` (mongoose 8) ; le projet n'utilise ni `mongodb+srv://` ni OIDC | tous les services | passer à mongoose 9 et relancer tous les tests |
| Sous Docker Desktop, toutes les requêtes arrivent avec la même IP (`172.18.0.1`) : la « limite par IP » est commune à tous les clients | `gateway/src/middlewares/rateLimit.js` | limiter par utilisateur du token |
| JWT sans durée de vie maximale ni émetteur (`iss`) vérifié ; token gardé dans `sessionStorage` (lisible par un script de la page : l'interface échappe tout ce qu'elle affiche, mais il n'y a pas de CSP) | gateway, interface | `iss`, `exp` maximum, en-tête Content-Security-Policy |
| Informations internes visibles : `X-Powered-By: Express`, `X-Instance`, message d'erreur Consul | services, gateway | `app.disable('x-powered-by')`, messages génériques |
| Les conteneurs tournent en `root` ; MongoDB et Consul sans mot de passe (réservés au PC) | `Dockerfile`, `docker-compose.yml` | `USER node`, authentification MongoDB, ACL Consul |
| Quelques exports jamais utilisés ; la fonction `publish` est présente dans le `config/rabbitmq.js` du Notification Service, qui ne publie rien (même fichier dans chaque service) | `utils/`, `config/` | les retirer |
| L'ancien mot de passe RabbitMQ (`winl9it`) reste dans l'**historique** Git : il a été changé, il ne fonctionne plus | historique Git | — |
| Après un `docker kill`, Docker relance l'instance : les 502 durent jusqu'à ce que Consul la revoie saine (10 s au plus) | `docker-compose.yml` | — |
| Un service lancé avec `npm run dev` pendant que la pile Docker tourne rejoint la même file RabbitMQ et traite des messages avec sa base locale | `.env` de chaque service | arrêter la pile, ou mettre `RABBITMQ_URL=amqp://localhost:5699` |

## Guide Git (pour l'équipe)

Règle d'or : chacun travaille sur **sa branche** ; tout se rassemble dans `integration` par une **pull request** ;
`main` ne reçoit que la version finale. Jamais de `git push --force`, jamais de push sur `main`, jamais de `.env`.

**1. Cloner (une seule fois)**

```bash
git clone https://github.com/dhiamnajja04-ship-it/winl9it.git
cd winl9it
git config user.name "Prénom Nom"          # votre nom : il signe vos commits
git config user.email "vous@exemple.com"   # l'e-mail de votre compte GitHub
```

**2. Aller sur sa branche**

```bash
git fetch origin
git switch user-service        # Adem ; lost-item-service (Feres), found-item-service (Aymen),
                               # verification-service (Yassine), matching-service (Dhia)
git pull                       # les derniers commits de SA branche
```

**3. Récupérer `integration`** (le travail des autres), avant de commencer et avant une pull request

```bash
git fetch origin
git merge origin/integration   # sur sa branche ; s'il y a un conflit : voir l'étape 7
```

**4. Committer**

```bash
git status                     # ce qui a changé
git add user-service/src/controllers/user.controller.js      # ses fichiers, un par un (jamais .env ni node_modules)
git commit -m "User Service : un ADMIN ne peut pas se supprimer"
```

**5. Pousser**

```bash
git push                       # la première fois sur une nouvelle branche : git push -u origin <branche>
```

**6. Pull request** (vers `integration`, jamais directement vers `main`)

Sur GitHub : **Pull requests** → **New pull request** → *base* : `integration` ← *compare* : votre branche →
**Create pull request**, avec ce qui change et le résultat des tests. Dhia la relit puis la fusionne.

**7. Régler un conflit** (deux personnes ont changé les mêmes lignes)

```bash
git merge origin/integration   # Git annonce « CONFLICT (content): Merge conflict in <fichier> »
git status                     # les fichiers en conflit sont « both modified »
```

Ouvrir chaque fichier : Git a mis les deux versions entre des repères.

```text
<<<<<<< HEAD
votre version
=======
la version d'integration
>>>>>>> origin/integration
```

Garder le bon code (souvent un peu des deux), **supprimer les trois lignes de repères**, relancer les tests, puis :

```bash
git add <fichier>
git commit                     # termine la fusion
git push
```

Perdu ? `git merge --abort` revient à l'état d'avant la fusion. Dans VS Code, les boutons « Accept Current »,
« Accept Incoming », « Accept Both » au-dessus du conflit font la même chose.

## Organisation du dépôt

- Chaque service a **son dossier**, son `README.md`, sa base, son port, son `.env.example` et sa collection Postman.
- Une branche par membre (voir « Travailler sur son service ») ; branche commune : `integration` ; `main` reçoit la version finale par une pull request validée.
- Ne jamais committer `node_modules/` ni `.env` (déjà dans `.gitignore`) ; ne jamais faire `git push --force`.
- Les règles et l'avancement sont dans [CLAUDE.md](CLAUDE.md).
