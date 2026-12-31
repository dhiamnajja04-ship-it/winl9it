# WinL9it — Found Item Service

Responsable : **Aymen Manai** · Port **3003** · Base `winl9it_found_db` · Nom Consul `found-item-service`

Rôle : les **annonces d'objets retrouvés**, avec leurs photos et un **détail secret**. À chaque nouvelle annonce, le
service prévient le Matching Service par RabbitMQ (`found-item.created`), qui cherche les objets perdus qui lui ressemblent.

## Entités

| Entité | Champs | Règles |
|---|---|---|
| **FoundItem** | `title`, `description`, `category`, `location { lat, lng }`, `place`, `date`, **`secretDetail`**, `status`, `userId`, `closedAt`, `closedReason` | Auteur = utilisateur du token (jamais le corps de la requête) · date de la découverte pas dans le futur · mêmes catégories que le matching · modifier / supprimer : **auteur, MODERATOR, ADMIN** · plus de modification une fois `FERMÉE` |
| **FoundItemMedia** | `itemId`, `mimeType`, `size`, `originalName`, `data`, `userId` | Photo **JPEG ou PNG** (type vérifié dans le contenu du fichier, pas avec son nom) · **2 Mo** maximum · **5** par annonce · gardée dans MongoDB, jamais dans les listes |

**Statut** : `OUVERTE` → `ARCHIVÉE` (retirée) ⇄ `OUVERTE` ; `OUVERTE` → `FERMÉE` (objet restitué, état final).
L'événement `verification.returned` ferme l'annonce, même archivée.

## Détail secret

`secretDetail` (3 à 200 caractères, **obligatoire**) : un détail que seul le vrai propriétaire peut connaître
(gravure, fond d'écran, contenu d'une poche…). Il permet au modérateur de vérifier une demande de restitution
(verification-service) : le demandeur décrit l'objet, le modérateur compare avec ce détail.

| Qui lit | Détail secret |
|---|---|
| Public, autre utilisateur | **jamais** |
| Auteur de l'annonce, MODERATOR, ADMIN | oui, dans le détail `GET /api/found-items/:id` (et les réponses de création / modification) |
| Listes, `/mine`, recherche `q`, événement `found-item.created` | **jamais** |

Dans le modèle, `select: false` : MongoDB ne le renvoie que si on le demande (`.select('+secretDetail')`), et le
contrôleur le retire si l'utilisateur n'a pas le droit ([src/controllers/foundItem.controller.js](src/controllers/foundItem.controller.js)).

## Routes

Via la gateway : lecture **publique** ; écriture avec un token. Une lecture **avec** un token transmet l'utilisateur
(nécessaire pour `/mine`).

| Méthode | Route | Qui | |
|---|---|---|---|
| POST | `/api/found-items` | connecté | Créer (publie `found-item.created`) |
| GET | `/api/found-items` | public | Liste : `q` (titre, description, lieu), `category`, `status`, `userId`, `from`, `to`, `sort` (`recent`, `ancien`, `date`), `page`, `limit` |
| GET | `/api/found-items/mine` | connecté | Mes annonces (mêmes filtres) |
| GET | `/api/found-items/:id` | public | Détail + liste des photos |
| PUT | `/api/found-items/:id` | auteur, MOD, ADMIN | Modifier (`userId` et `status` envoyés sont ignorés) |
| PATCH | `/api/found-items/:id/status` | auteur, MOD, ADMIN | `{ status, comment }` |
| DELETE | `/api/found-items/:id` | auteur, MOD, ADMIN | Supprimer, avec ses photos (publie `found-item.deleted`) |
| POST | `/api/found-items/:id/media` | auteur, MOD, ADMIN | Photo : `multipart/form-data`, champ `photo` → `413` trop grosse, `415` ni JPEG ni PNG |
| GET | `/api/found-items/:id/media/:mediaId` | public | L'image elle-même |
| DELETE | `/api/found-items/:id/media/:mediaId` | auteur, MOD, ADMIN | Supprimer une photo |

Les droits sont vérifiés **avant** de recevoir le fichier (`loadOwnItem`), puis multer limite la taille à 2 Mo.

## RabbitMQ

| | Clé | Contenu |
|---|---|---|
| Publié | `found-item.created` | `{ id, category, description, location: { lat, lng }, date, userId }` (description = titre + description) |
| Publié | `found-item.deleted` | `{ id }` : le Matching Service supprime sa copie et rejette les propositions |
| Reçu (file `found-item-service.events`) | `verification.returned` | `{ foundItemId, requestId, … }` → annonce `FERMÉE` |

**Boîte d'envoi** ([src/messaging/outbox.js](src/messaging/outbox.js)) : le message est d'abord **enregistré dans
MongoDB** (`OutboxMessage`), puis envoyé. Si RabbitMQ est éteint, l'annonce est quand même créée (`201`) et le
message part dès que RabbitMQ revient (nouvel essai toutes les 5 s). `/health` affiche `messagesEnAttente`.

**Idempotence** : `verification.returned` reçu deux fois ne change rien la 2e fois (une seule opération
« fermer si elle n'est pas déjà fermée »). Message invalide → file `found-item-service.events.errors`, avec la raison.

## Lancer

```bash
cd found-item-service
npm install
copy .env.example .env     # RABBITMQ_PASS = celui du .env racine
npm run dev                # http://localhost:3003/api-docs
```

Avec Docker : `docker compose up -d --build` à la racine.

## Tester

Collection [postman/WinL9it-Found-Item-Service.postman_collection.json](postman/WinL9it-Found-Item-Service.postman_collection.json),
**via la gateway**, lancée **depuis la racine du dépôt** (les photos de test sont dans `tests/files/`) :

```bash
cd gateway && npm install && npm run token -- --postman && cd ..
npx newman run found-item-service/postman/WinL9it-Found-Item-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
```

→ 80 requêtes, **143 assertions** : création (auteur imposé, validations), lecture publique, recherche, filtres
(catégorie, auteur, statut, dates), pagination, tri, injection, droits (auteur / autre / MODERATOR / ADMIN), statut,
photos (JPEG, PNG, faux JPEG `415`, 2,2 Mo `413`, 5 maximum), **détail secret** (absent pour le public, pour un autre
utilisateur, dans les listes et la recherche ; visible pour l'auteur et un MODERATOR), suppression. Les comptes et annonces de test sont supprimés.

## Structure

```
found-item-service/
├── Dockerfile · .dockerignore · .env.example
├── postman/                         # Collection (via la gateway)
└── src/
    ├── server.js                    # Démarrage, Consul, RabbitMQ, boîte d'envoi, arrêt propre
    ├── app.js                       # Express, /health, routes, Swagger
    ├── config/db.js · consul.js · rabbitmq.js · rabbitmqUrl.js
    ├── models/FoundItem.js · FoundItemMedia.js · OutboxMessage.js
    ├── controllers/foundItem.controller.js · media.controller.js
    ├── routes/foundItem.routes.js
    ├── messaging/events.js          # Ce qui est publié et reçu
    ├── messaging/outbox.js          # Boîte d'envoi
    ├── middlewares/identity.js · upload.js · errorHandler.js · validateObjectId.js
    └── utils/workflow.js · photos.js
```
