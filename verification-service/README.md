# WinL9it — Verification Service

Responsable : **Yassine Ghali** · Port **3005** · Base `winl9it_verification_db` · Nom Consul `verification-service`

Rôle : **rendre l'objet à la bonne personne.** Le propriétaire d'un objet perdu demande la restitution d'un objet
retrouvé, avec une preuve ; un MODERATOR ou un ADMIN compare la preuve avec le **détail secret** de l'annonce retrouvée,
puis approuve ou refuse. Par RabbitMQ, la décision se propage aux autres services.

## Entités

| Entité | Champs | Règles |
|---|---|---|
| **VerificationRequest** | `matchId`, `lostItemId`, `foundItemId`, `requesterId`, `proof`, `status`, `decidedBy`, `decisionComment`, `decidedAt`, `returnedAt`, `finderId`, `returnPlace`, `returnAt` | Demandeur = **auteur de l'objet perdu** · correspondance `PROPOSÉ` ou `CONFIRMÉ` · preuve de 10 à 1000 caractères · **une seule demande active** par correspondance (index unique partiel : même deux demandes au même instant) |
| **VerificationStatus** | `requestId`, `from`, `to`, `by`, `role`, `comment` | Historique : une ligne par changement (qui, quand, pourquoi) |
| **ReturnMessage** | `requestId`, `authorId`, `text`, `readAt` | Un message de la discussion · 1 à 500 caractères |
| **Presence** | `userId`, `lastSeenAt` | Dernière connexion, une ligne par utilisateur · « en ligne » = moins de 45 s |

**Statuts** :

```
EN_ATTENTE ──► APPROUVÉE ──► RESTITUÉE (objet remis)
     └──────► REFUSÉE (raison obligatoire)
```

- Décider : **MODERATOR ou ADMIN** (vérifié par la gateway et par le service), jamais sur **sa propre** demande.
- Deux modérateurs au même instant : une seule décision est enregistrée (mise à jour « si le statut n'a pas changé »),
  un seul message part ; l'autre reçoit `409`.
- Commentaire de décision : 500 caractères au plus, vérifié **avant** d'enregistrer (sinon la décision serait
  gardée sans que l'événement parte).
- Avant d'approuver, la correspondance est redemandée au Matching Service (elle a pu être rejetée entre-temps).
- Avant de remettre l'objet (`RESTITUÉE`), elle est redemandée aussi, et doit être `CONFIRMÉ` : si elle a été rejetée
  ou supprimée après l'approbation → `409` / `404`, et rien ne part (les annonces ne sont pas fermées).

## Communication avec les autres services

**Synchrone (HTTP)**, pour vérifier une demande — l'adresse vient de **Consul** ([src/utils/services.js](src/utils/services.js)) :

| Appel | Pour savoir |
|---|---|
| matching-service `GET /api/matches/:id` | la correspondance existe, son statut, ses `lostItemId` / `foundItemId` |
| lost-item-service `GET /api/lost-items/:id` | le demandeur est bien l'auteur de l'objet perdu, l'objet n'est pas déjà restitué |
| found-item-service `GET /api/found-items/:id` | qui a trouvé l'objet (`finderId`) ; s'il ne répond pas, la demande continue |

Service appelé indisponible → `503` (« Vérification impossible pour le moment »).

**Asynchrone (RabbitMQ)**, pour propager la décision — par la **boîte d'envoi** (`OutboxMessage`) : la décision est
enregistrée même si RabbitMQ est éteint, le message part à son retour.

| Décision | Clé | Effet |
|---|---|---|
| APPROUVÉE | `verification.approved` | correspondance → `CONFIRMÉ` (les propositions concurrentes sont rejetées) ; notification « demande approuvée » |
| REFUSÉE | `verification.rejected` | notification « demande refusée », avec la raison |
| RESTITUÉE | `verification.returned` | correspondance → `RESTITUÉ` ; annonce perdue et annonce retrouvée → `FERMÉE` |

Contenu : `{ requestId, matchId, lostItemId, foundItemId, requesterId }` (+ `reason` si refusée). Chaque service qui
les reçoit ne fait rien la 2e fois (correspondance déjà `CONFIRMÉ` ou `RESTITUÉ`, annonce déjà `FERMÉE`).

## Routes

Via la gateway : **token obligatoire, même pour lire**.

| Méthode | Route | Qui | |
|---|---|---|---|
| POST | `/api/verifications` | connecté | `{ matchId, proof }` → `201 EN_ATTENTE` |
| GET | `/api/verifications` | connecté | Les siennes (USER) ; toutes (MODERATOR, ADMIN) · filtres `status`, `matchId`, `requesterId`, pagination |
| GET | `/api/verifications/:id` | demandeur, MOD, ADMIN | Détail |
| PUT | `/api/verifications/:id` | demandeur | Modifier la preuve (tant que `EN_ATTENTE`) |
| DELETE | `/api/verifications/:id` | demandeur (`EN_ATTENTE`), ADMIN | Supprimer (et son historique) |
| PATCH | `/api/verifications/:id/status` | MOD, ADMIN | `{ status, comment }`, plus `{ returnPlace, returnAt }` pour approuver avec un rendez-vous |
| GET | `/api/verifications/:id/history` | demandeur, MOD, ADMIN | Historique |
| POST | `/api/verifications/presence` | connecté | « Je suis là » → `{ unread }` |
| GET | `/api/verifications/conversations` | connecté | Mes conversations |
| GET / POST | `/api/verifications/:id/messages` | les deux personnes (MOD, ADMIN : lire) | Lire, écrire `{ text }` |
| PATCH | `/api/verifications/:id/messages/read` | les deux personnes | Marquer lus |

## Discussion

Elle s'ouvre **après** l'accord du modérateur : avant, un faux propriétaire pourrait demander le détail secret à la personne
qui a trouvé l'objet. Après « objet remis », elle se lit mais ne s'écrit plus. Pas de WebSocket : la page redemande les messages
toutes les 3 s, seulement quand elle est affichée. Test : `postman/WinL9it-Discussion.postman_collection.json` (72 assertions).

## Lancer

```bash
cd verification-service
npm install
copy .env.example .env     # RABBITMQ_PASS = celui du .env racine
npm run dev                # http://localhost:3005/api-docs
```

Avec Docker : `docker compose up -d --build` à la racine.

## Tester

Collection [postman/WinL9it-Verification-Service.postman_collection.json](postman/WinL9it-Verification-Service.postman_collection.json),
**via la gateway** — parcours réel : vraies annonces perdue et retrouvée → correspondance automatique → demandes →
refus, approbation, remise ; les effets RabbitMQ sont attendus (la requête est répétée jusqu'au résultat) :

```bash
cd gateway && npm install && npm run token -- --postman && cd ..
npx newman run verification-service/postman/WinL9it-Verification-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
```

→ 109 requêtes, **153 assertions** : accès (401, 403 gateway), création (auteur de l'objet perdu seulement, 400, 404,
409), lecture (les siennes / toutes), preuve, suppression, refus (raison obligatoire), sa propre demande (403),
approbation → `CONFIRMÉ`, remise → `RESTITUÉ` + annonces `FERMÉE`, historique complet, commentaire de plus de
500 caractères (`400`, rien n'est enregistré), objet remis sur une correspondance rejetée après l'approbation (`409`,
les annonces restent `OUVERTE`).

## Structure

```
verification-service/
├── Dockerfile · .dockerignore · .env.example
├── postman/                              # Collection (via la gateway)
└── src/
    ├── server.js                         # Démarrage, Consul, RabbitMQ (publication), boîte d'envoi
    ├── app.js                            # Express, /health, routes, Swagger
    ├── config/db.js · consul.js (+ discover) · rabbitmq.js · rabbitmqUrl.js
    ├── models/VerificationRequest.js · VerificationStatus.js · ReturnMessage.js · Presence.js · OutboxMessage.js
    ├── controllers/verification.controller.js · discussion.controller.js
    ├── routes/verification.routes.js
    ├── messaging/events.js · outbox.js
    ├── middlewares/identity.js · errorHandler.js · validateObjectId.js
    └── utils/services.js (appels HTTP via Consul) · workflow.js · meeting.js (rendez-vous)
```
