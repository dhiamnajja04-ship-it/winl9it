# WinL9it — Contrats entre services

Ce document fixe ce que chaque service **expose** et **attend** des autres : ports, noms Consul, routes,
champs, rôles et événements RabbitMQ. Un changement ici se discute avec toute l'équipe.

## 1. Services, ports, bases

| Service | Membre | Port | Nom Consul | Base MongoDB | Entités |
|---|---|---|---|---|---|
| API Gateway | Dhia | **3000** | — | — | — |
| user-service | Adem | 3001 | `user-service` | `winl9it_user_db` | User, Role |
| lost-item-service | Feres | 3002 | `lost-item-service` | `winl9it_lost_db` | LostItem, LostItemMedia |
| found-item-service | Aymen | 3003 | `found-item-service` | `winl9it_found_db` | FoundItem, FoundItemMedia |
| matching-service | Dhia | 3004 | `matching-service` | `winl9it_matching_db` | Match, MatchFeedback, Post |
| verification-service | Yassine | 3005 | `verification-service` | `winl9it_verification_db` | VerificationRequest, VerificationStatus, ReturnMessage, Presence |
| notification-service | partagé | 3006 | `notification-service` | `winl9it_notification_db` | Notification |

- Chaque service a **sa propre base** et ne lit jamais celle d'un autre.
- Docker : un conteneur `mongo` pour les nouveaux services (une base chacun) ; matching-service garde
  son conteneur `mongo-matching` et son volume.
- Seul le port **3000** est ouvert au réseau. Les services n'ont pas de port publié en Docker.
- Chaque service s'inscrit lui-même dans Consul, avec un check `GET /health` toutes les 10 s.

## 2. Identité et rôles

**Token JWT** signé par user-service en **HS256**, avec le même `JWT_SECRET` que la gateway, valable 2 h :

```json
{ "sub": "<_id de l'utilisateur>", "role": "USER" | "MODERATOR" | "ADMIN", "exp": 1767225600 }
```

- La gateway vérifie le token, **supprime** les en-têtes `X-User-Id` / `X-User-Role` envoyés par le client,
  puis les écrit à partir du token. L'en-tête `Authorization` n'est pas transmis aux services.
- Les services lisent l'utilisateur **uniquement** dans `X-User-Id` / `X-User-Role` (jamais dans le corps).
  Sans `X-User-Id`, une route qui a besoin de l'utilisateur répond `401`.
- **Rôles** : `USER` (par défaut à l'inscription), `MODERATOR`, `ADMIN`. Un rôle créé par un ADMIN a un
  **niveau** (`USER`, `MODERATOR` ou `ADMIN`) : c'est ce niveau qui va dans le token.

## 3. Accès par la gateway

| Préfixe | Service | Accès |
|---|---|---|
| `/api/auth` | user-service | **public** (inscription, connexion) |
| `/api/users`, `/api/roles` | user-service | **token obligatoire**, même pour lire |
| `/api/lost-items` | lost-item-service | lecture publique, écriture avec token |
| `/api/found-items` | found-item-service | lecture publique, écriture avec token |
| `/api/matches`, `/api/feedbacks`, `/api/posts` | matching-service | lecture publique, écriture avec token |
| `/api/verifications` | verification-service | **token obligatoire**, même pour lire |
| `/api/notifications` | notification-service | **token obligatoire**, même pour lire |

**Lecture publique** : un `GET` sans token est anonyme ; un `GET` **avec** un token le fait vérifier (`401` s'il est
invalide) et l'utilisateur est transmis (« mes annonces », détail secret visible par l'auteur…).

Règles de rôle vérifiées **par la gateway** (`403`) :
- `PUT`, `PATCH …/status`, `DELETE` sur `/api/matches/:id` : `MODERATOR`, `ADMIN` ;
- `PATCH /api/verifications/:id/status` : `MODERATOR`, `ADMIN`.

Les autres droits (auteur, ADMIN…) sont vérifiés **par le service** (`403`).

**Réponses** : JSON `{ success, message, data }` ; liste paginée : `{ success, total, page, pages, data }`.
Codes : `400` données invalides · `401` sans token ou sans identité · `403` droit insuffisant · `404` introuvable ·
`409` règle métier · `413` fichier trop gros · `415` type de fichier refusé · `502` / `503` service indisponible.

## 4. Routes

### user-service (Adem)

| Méthode | Route | Qui | Rôle |
|---|---|---|---|
| POST | `/api/auth/register` | public | Inscription `{ name, email, password }` → **toujours `USER`** ; renvoie `{ token, user }` |
| POST | `/api/auth/login` | public | Connexion `{ email, password }` → `{ token, user }` ; `401` si incorrect, `403` si compte désactivé |
| GET / PUT | `/api/users/me` | connecté | Mon profil ; modifier `name`, ou `password` avec `currentPassword` |
| GET | `/api/users` | ADMIN | Liste (recherche `q`, filtre `role`, `active`, pagination) |
| POST | `/api/users` | ADMIN | Créer un utilisateur avec un rôle |
| GET / PUT / DELETE | `/api/users/:id` | ADMIN | Détail, modifier (`name`, `email`, `role`, `active`), supprimer |
| GET | `/api/roles`, `/api/roles/:id` | connecté | Rôles |
| POST / PUT / DELETE | `/api/roles`, `/api/roles/:id` | ADMIN | Gérer les rôles `{ name, description, level }` |

- Le mot de passe est haché avec **bcrypt** et n'est **jamais renvoyé**.
- `USER`, `MODERATOR`, `ADMIN` sont des rôles système : ils ne peuvent être ni supprimés ni renommés.
  Un rôle utilisé par un utilisateur ne peut pas être supprimé (`409`).
- Un ADMIN ne peut ni se supprimer, ni changer son propre rôle, ni se désactiver (il resterait sans administrateur).
- Premier ADMIN : `npm run create-admin` (script, voir le README du service).

### lost-item-service (Feres) et found-item-service (Aymen)

Même API pour les deux, avec `/api/lost-items` ou `/api/found-items` :

| Méthode | Route | Qui | Rôle |
|---|---|---|---|
| POST | `/` | connecté | Créer une annonce ; publie l'événement `…created` |
| GET | `/` | public | Liste : `q` (titre, description, lieu), `category`, `status`, `userId`, `from`, `to` (dates), `sort`, `page`, `limit` |
| GET | `/mine` | connecté | Mes annonces |
| GET | `/:id` | public | Détail (avec la liste des photos) |
| PUT | `/:id` | auteur, MODERATOR, ADMIN | Modifier |
| PATCH | `/:id/status` | auteur, MODERATOR, ADMIN | Changer le statut `{ status }` |
| DELETE | `/:id` | auteur, MODERATOR, ADMIN | Supprimer (et ses photos) ; publie `…deleted` |
| POST | `/:id/media` | auteur, MODERATOR, ADMIN | Ajouter une photo : `multipart/form-data`, champ `photo` |
| GET | `/:id/media/:mediaId` | public | L'image elle-même |
| DELETE | `/:id/media/:mediaId` | auteur, MODERATOR, ADMIN | Supprimer une photo |

**Champs d'une annonce**

| Champ | Règle |
|---|---|
| `title` | 3 à 100 caractères |
| `description` | 10 à 2000 caractères |
| `category` | `Accessoires`, `Clés`, `Électronique`, `Documents`, `Vêtements`, `Portefeuille`, `Autre` |
| `location` | `{ lat, lng }` (nombres, lat entre -90 et 90, lng entre -180 et 180) |
| `place` | lieu en texte, 100 caractères max (facultatif) |
| `date` | date de la perte ou de la découverte, pas dans le futur |
| `status` | `OUVERTE` → `ARCHIVÉE` (retirée par l'auteur) ⇄ `OUVERTE` ; `OUVERTE` → `FERMÉE` (objet restitué, état final) |
| `userId` | auteur : **toujours** `X-User-Id` |
| `secretDetail` | **FoundItem seulement**, obligatoire, 3 à 200 caractères : un détail que seul le vrai propriétaire connaît. Visible uniquement par l'auteur, MODERATOR et ADMIN ; jamais dans les listes ni dans les événements |

**Photos** : JPEG ou PNG uniquement (contenu vérifié, pas seulement l'extension), **2 Mo** maximum, **5** par annonce.
`413` si trop grosse, `415` si autre type. Stockées dans la base du service (entité `…Media`).

### matching-service (Dhia)

Inchangé : voir [matching-service/README.md](../matching-service/README.md). Il publie en plus `match.created`
et reçoit `verification.approved` / `verification.returned`.

### verification-service (Yassine)

| Méthode | Route | Qui | Rôle |
|---|---|---|---|
| POST | `/api/verifications` | connecté | Demander la restitution `{ matchId, proof }` |
| GET | `/api/verifications` | connecté | Les siennes ; toutes pour MODERATOR / ADMIN (filtres `status`, `matchId`, pagination) |
| GET | `/api/verifications/:id` | demandeur, MODERATOR, ADMIN | Détail |
| PUT | `/api/verifications/:id` | demandeur | Modifier la preuve (tant que `EN_ATTENTE`) |
| DELETE | `/api/verifications/:id` | demandeur (si `EN_ATTENTE`), ADMIN | Supprimer |
| PATCH | `/api/verifications/:id/status` | MODERATOR, ADMIN | Décider `{ status, comment }`, avec le rendez-vous `{ returnPlace, returnAt }` pour `APPROUVÉE` |
| GET | `/api/verifications/:id/history` | demandeur, MODERATOR, ADMIN | Historique des statuts (entité VerificationStatus) |
| POST | `/api/verifications/presence` | connecté | « Je suis là » : met à jour ma dernière connexion ; renvoie `{ unread }`, mes messages non lus |
| GET | `/api/verifications/conversations` | connecté | Mes conversations, avec le rendez-vous, le dernier message, « en ligne » |
| GET | `/api/verifications/:id/messages` | les deux personnes, MODERATOR, ADMIN | La conversation et ses 200 derniers messages |
| POST | `/api/verifications/:id/messages` | les deux personnes | Écrire `{ text }` (1 à 500 caractères) |
| PATCH | `/api/verifications/:id/messages/read` | les deux personnes | Marquer lus les messages reçus |

- `proof` : 10 à 1000 caractères (description de l'objet, du détail secret, de la facture…).
- Le demandeur doit être **l'auteur de l'objet perdu** de la correspondance ; la correspondance doit être `PROPOSÉ` ou
  `CONFIRMÉ`. Le service le vérifie en appelant matching-service et lost-item-service (HTTP, adresses trouvées par Consul).
- Une seule demande active (`EN_ATTENTE` ou `APPROUVÉE`) par correspondance.
- Statuts : `EN_ATTENTE` → `APPROUVÉE` | `REFUSÉE` (commentaire obligatoire) ; `APPROUVÉE` → `RESTITUÉE` (objet remis).
- Un modérateur ne décide jamais de **sa propre** demande (`403`). Deux décisions au même instant : une seule passe (`409`).
- Service appelé indisponible (matching, lost-item) → `503`. Found Item Service indisponible : la demande est quand même créée.
- **Rendez-vous** : `returnPlace` (3 à 100 caractères) et `returnAt` (date ISO avec fuseau, dans le futur), les deux ensemble.
  Facultatifs pour l'API, obligatoires dans l'interface. `finderId` = auteur de l'annonce retrouvée, demandé à found-item-service.
- **Discussion** : « les deux personnes » = le demandeur et `finderId` (autre personne : `403`). Fermée avant l'approbation (`409`),
  ouverte quand la demande est `APPROUVÉE`, en lecture seule après `RESTITUÉE` (`409` pour écrire).
- La dernière connexion (`Presence`) n'est visible que par l'autre personne de la conversation. « En ligne » = vu il y a moins de 45 s.
  Les messages montrent un rôle (`PROPRIÉTAIRE`, `TROUVEUR`), jamais un nom, un email ou un téléphone.

### notification-service (partagé)

| Méthode | Route | Qui | Rôle |
|---|---|---|---|
| GET | `/api/notifications` | connecté | **Les siennes seulement** (filtre `read=true|false`, pagination) |
| GET | `/api/notifications/unread-count` | connecté | Nombre de non lues |
| GET | `/api/notifications/:id` | destinataire | Détail |
| PATCH | `/api/notifications/:id/read` | destinataire | Marquer lue (`{ read: false }` : non lue) |
| PATCH | `/api/notifications/read-all` | connecté | Tout marquer lu |
| DELETE | `/api/notifications/:id` | destinataire | Supprimer |

Les notifications sont créées **uniquement** à partir des événements RabbitMQ. Pas d'e-mail.

## 5. Événements RabbitMQ

Exchange **`winl9it.events`**, type **topic**, **durable**. Messages JSON, persistants.

| Clé | Publié par | Reçu par | Contenu |
|---|---|---|---|
| `lost-item.created` | lost-item-service | matching-service | `{ id, category, description, location: { lat, lng }, date, userId }` |
| `found-item.created` | found-item-service | matching-service | idem (**sans** `secretDetail`) |
| `lost-item.deleted` / `found-item.deleted` | lost / found-item-service | matching-service | `{ id }` |
| `match.created` | matching-service | notification-service | `{ matchId, lostItemId, foundItemId, category, score, lostUserId, foundUserId }` |
| `verification.approved` | verification-service | matching-service, notification-service | `{ requestId, matchId, lostItemId, foundItemId, requesterId, finderId, returnPlace, returnAt }` (les trois derniers peuvent être `null`) |
| `verification.rejected` | verification-service | notification-service | `{ requestId, matchId, lostItemId, foundItemId, requesterId, reason }` |
| `verification.returned` | verification-service | matching-service, lost-item-service, found-item-service | `{ requestId, matchId, lostItemId, foundItemId, requesterId }` |

**Files** (durables, une par service consommateur, partagée entre ses instances, + une file d'erreurs) :

| File | Clés |
|---|---|
| `matching-service.items` | `lost-item.created`, `found-item.created`, `lost-item.deleted`, `found-item.deleted`, `verification.approved`, `verification.returned` |
| `lost-item-service.events` | `verification.returned` |
| `found-item-service.events` | `verification.returned` |
| `notification-service.events` | `match.created`, `verification.approved`, `verification.rejected` |

**Effets**

| Événement | Effet |
|---|---|
| `lost-item.created` / `found-item.created` | matching-service crée les correspondances `PROPOSÉ` (score ≥ 50 **et** au moins un mot commun dans les descriptions, ou un sens proche si l'IA est active), puis publie `match.created` |
| `lost-item.deleted` / `found-item.deleted` | matching-service supprime sa copie de l'annonce et rejette ses propositions `PROPOSÉ` |
| `match.created` | une notification « Correspondance trouvée » à l'auteur de l'objet perdu et à celui de l'objet retrouvé (publié seulement si au moins un auteur est connu, d'après les copies reçues) |
| `verification.approved` | correspondance → `CONFIRMÉ` ; notification « Demande approuvée » au demandeur ; si un rendez-vous est fixé, « Remise de l'objet » (lieu et date) à la personne qui a trouvé l'objet |
| `verification.rejected` | notification « Demande refusée » (avec la raison) au demandeur |
| `verification.returned` | correspondance → `RESTITUÉ` ; les deux annonces → `FERMÉE` |

**Fiabilité**
- **Publication** : le message est d'abord enregistré dans la base du service (boîte d'envoi, `OutboxMessage`),
  puis envoyé. Si RabbitMQ est éteint, l'annonce est quand même créée et le message part dès que RabbitMQ revient
  (nouvel essai toutes les 5 s).
- **Réception** : `ack` seulement après le traitement ; message invalide → file `<file>.errors` avec la raison.
- **Idempotence** : un message reçu deux fois n'a pas de double effet (correspondance déjà `CONFIRMÉ`, annonce déjà
  `FERMÉE`, notification déjà créée : index unique `userId` + `key`).
