# WinL9it — Lost Item Service

Responsable : **Feres Ajili** · Port **3002** · Base `winl9it_lost_db` · Nom Consul `lost-item-service`

Rôle : les **annonces d'objets perdus**, avec leurs photos. À chaque nouvelle annonce, le service prévient le
Matching Service par RabbitMQ (`lost-item.created`), qui cherche tout seul les objets retrouvés qui lui ressemblent.

## Entités

| Entité | Champs | Règles |
|---|---|---|
| **LostItem** | `title`, `description`, `category`, `location { lat, lng }`, `place`, `date`, `status`, `userId`, `closedAt`, `closedReason` | Auteur = utilisateur du token (jamais le corps de la requête) · date de la perte pas dans le futur · mêmes catégories que le matching · modifier / supprimer : **auteur, MODERATOR, ADMIN** · plus de modification une fois `FERMÉE` |
| **LostItemMedia** | `itemId`, `mimeType`, `size`, `originalName`, `data`, `userId` | Photo **JPEG ou PNG** (type vérifié dans le contenu du fichier, pas avec son nom) · **2 Mo** maximum · **5** par annonce · gardée dans MongoDB, jamais dans les listes |

**Statut** : `OUVERTE` → `ARCHIVÉE` (retirée) ⇄ `OUVERTE` ; `OUVERTE` → `FERMÉE` (objet restitué, état final).
L'événement `verification.returned` ferme l'annonce, même archivée.

## Routes

Via la gateway : lecture **publique** ; écriture avec un token. Une lecture **avec** un token transmet l'utilisateur
(nécessaire pour `/mine`).

| Méthode | Route | Qui | |
|---|---|---|---|
| POST | `/api/lost-items` | connecté | Créer (publie `lost-item.created`) |
| GET | `/api/lost-items` | public | Liste : `q` (titre, description, lieu), `category`, `status`, `userId`, `from`, `to`, `sort` (`recent`, `ancien`, `date`), `page`, `limit` |
| GET | `/api/lost-items/mine` | connecté | Mes annonces (mêmes filtres) |
| GET | `/api/lost-items/:id` | public | Détail + liste des photos |
| PUT | `/api/lost-items/:id` | auteur, MOD, ADMIN | Modifier (`userId` et `status` envoyés sont ignorés) |
| PATCH | `/api/lost-items/:id/status` | auteur, MOD, ADMIN | `{ status, comment }` |
| DELETE | `/api/lost-items/:id` | auteur, MOD, ADMIN | Supprimer, avec ses photos (publie `lost-item.deleted`) |
| POST | `/api/lost-items/:id/media` | auteur, MOD, ADMIN | Photo : `multipart/form-data`, champ `photo` → `413` trop grosse, `415` ni JPEG ni PNG |
| GET | `/api/lost-items/:id/media/:mediaId` | public | L'image elle-même |
| DELETE | `/api/lost-items/:id/media/:mediaId` | auteur, MOD, ADMIN | Supprimer une photo |

Les droits sont vérifiés **avant** de recevoir le fichier (`loadOwnItem`), puis multer limite la taille à 2 Mo.

## RabbitMQ

| | Clé | Contenu |
|---|---|---|
| Publié | `lost-item.created` | `{ id, category, description, location: { lat, lng }, date, userId }` (description = titre + description) |
| Publié | `lost-item.deleted` | `{ id }` : le Matching Service supprime sa copie et rejette les propositions |
| Reçu (file `lost-item-service.events`) | `verification.returned` | `{ lostItemId, requestId, … }` → annonce `FERMÉE` |

**Boîte d'envoi** ([src/messaging/outbox.js](src/messaging/outbox.js)) : le message est d'abord **enregistré dans
MongoDB** (`OutboxMessage`), puis envoyé. Si RabbitMQ est éteint, l'annonce est quand même créée (`201`) et le
message part dès que RabbitMQ revient (nouvel essai toutes les 5 s). `/health` affiche `messagesEnAttente`.

**Idempotence** : `verification.returned` reçu deux fois ne change rien la 2e fois (une seule opération
« fermer si elle n'est pas déjà fermée »). Message invalide → file `lost-item-service.events.errors`, avec la raison.

## Lancer

```bash
cd lost-item-service
npm install
copy .env.example .env     # RABBITMQ_PASS = celui du .env racine
npm run dev                # http://localhost:3002/api-docs
```

Avec Docker : `docker compose up -d --build` à la racine.

## Tester

Collection [postman/WinL9it-Lost-Item-Service.postman_collection.json](postman/WinL9it-Lost-Item-Service.postman_collection.json),
**via la gateway**, lancée **depuis la racine du dépôt** (les photos de test sont dans `tests/files/`) :

```bash
cd gateway && npm install && npm run token -- --postman && cd ..
npx newman run lost-item-service/postman/WinL9it-Lost-Item-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
```

→ 73 requêtes, **126 assertions** : création (auteur imposé, validations), lecture publique, recherche, filtres
(catégorie, auteur, statut, dates), pagination, tri, injection, droits (auteur / autre / MODERATOR / ADMIN), statut,
photos (JPEG, PNG, faux JPEG `415`, 2,2 Mo `413`, 5 maximum), suppression. Les comptes et annonces de test sont supprimés.

## Structure

```
lost-item-service/
├── Dockerfile · .dockerignore · .env.example
├── postman/                         # Collection (via la gateway)
└── src/
    ├── server.js                    # Démarrage, Consul, RabbitMQ, boîte d'envoi, arrêt propre
    ├── app.js                       # Express, /health, routes, Swagger
    ├── config/db.js · consul.js · rabbitmq.js · rabbitmqUrl.js
    ├── models/LostItem.js · LostItemMedia.js · OutboxMessage.js
    ├── controllers/lostItem.controller.js · media.controller.js
    ├── routes/lostItem.routes.js
    ├── messaging/events.js          # Ce qui est publié et reçu
    ├── messaging/outbox.js          # Boîte d'envoi
    ├── middlewares/identity.js · upload.js · errorHandler.js · validateObjectId.js
    └── utils/workflow.js · photos.js
```
