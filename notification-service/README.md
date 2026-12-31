# WinL9it — Notification Service

Service **partagé** par l'équipe · Port **3006** · Base `winl9it_notification_db` · Nom Consul `notification-service`

Rôle : **prévenir chaque utilisateur** de ce qui le concerne, sans e-mail : l'interface affiche ses notifications,
lues ou non lues. Le service ne fait que **recevoir** des événements RabbitMQ ; aucune route ne crée de notification.

## Entité

| Entité | Champs | Règles |
|---|---|---|
| **Notification** | `userId`, `type`, `title`, `message`, `link { matchId, requestId, lostItemId, foundItemId }`, `read`, `readAt`, `key` | **Chacun ne voit que les siennes**, même un ADMIN (une notification d'un autre → `404`) · `key` = événement d'origine : index unique `{ userId, key }` → un message reçu deux fois ne crée qu'**une** notification |

## Événements reçus (file `notification-service.events`)

| Clé | Publié par | Notification |
|---|---|---|
| `match.created` | matching-service | « **Correspondance trouvée** » à l'auteur de l'objet perdu ET à celui de l'objet retrouvé (une seule si c'est la même personne, aucune si aucun auteur n'est connu) |
| `verification.approved` | verification-service | « **Demande approuvée** » au demandeur ; si un rendez-vous est fixé : son lieu et sa date, et « **Remise de l'objet** » (type `RENDEZ_VOUS`) à la personne qui a trouvé l'objet |
| `verification.rejected` | verification-service | « **Demande refusée** » au demandeur, avec la raison |

Création « si elle n'existe pas déjà » en une seule opération (`updateOne` + `$setOnInsert` + `upsert`) : deux instances
qui reçoivent le même message en même temps ne créent pas de doublon. Message invalide → `notification-service.events.errors`.

## Routes

Via la gateway : **token obligatoire, même pour lire**.

| Méthode | Route | |
|---|---|---|
| GET | `/api/notifications` | Mes notifications, les plus récentes d'abord · `read=true|false`, `type`, pagination · renvoie aussi `unread` |
| GET | `/api/notifications/unread-count` | Nombre de non lues (badge de l'interface) |
| GET | `/api/notifications/:id` | Détail |
| PATCH | `/api/notifications/:id/read` | `{ read: true }` (par défaut) ou `{ read: false }` |
| PATCH | `/api/notifications/read-all` | Tout marquer lu |
| DELETE | `/api/notifications/:id` | Supprimer |

## Lancer

```bash
cd notification-service
npm install
copy .env.example .env     # RABBITMQ_PASS = celui du .env racine
npm run dev                # http://localhost:3006/api-docs
```

Avec Docker : `docker compose up -d --build` à la racine.

## Tester

Collection [postman/WinL9it-Notification-Service.postman_collection.json](postman/WinL9it-Notification-Service.postman_collection.json),
**via la gateway** : les notifications sont créées par le **vrai parcours** (annonces → correspondance automatique →
demande refusée → demande approuvée), la collection attend chaque effet RabbitMQ :

```bash
cd gateway && npm install && npm run token -- --postman && cd ..
npx newman run notification-service/postman/WinL9it-Notification-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
```

→ 52 requêtes, **75 assertions** : les 3 types de notification (messages, liens), 401 sans token, chacun ne voit que
les siennes (autre utilisateur, ADMIN : `404` / absentes), filtres, pagination, lu / non lu, tout lire, suppression.

## Structure

```
notification-service/
├── Dockerfile · .dockerignore · .env.example
├── postman/                                # Collection (via la gateway)
└── src/
    ├── server.js                           # Démarrage, Consul, RabbitMQ (réception), arrêt propre
    ├── app.js                              # Express, /health, routes, Swagger
    ├── config/db.js · consul.js · rabbitmq.js · rabbitmqUrl.js
    ├── models/Notification.js
    ├── controllers/notification.controller.js
    ├── routes/notification.routes.js
    ├── messaging/events.js                 # Événement → notification (sans doublon)
    └── middlewares/identity.js · errorHandler.js · validateObjectId.js
```
