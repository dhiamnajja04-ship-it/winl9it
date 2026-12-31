# WinL9it — User Service

Responsable : **Adem Nekaies** · Port **3001** · Base `winl9it_user_db` · Nom Consul `user-service`

Rôle : **qui est l'utilisateur ?** Inscription, connexion, profil, et pour l'ADMIN : gestion des utilisateurs
et des rôles. C'est ce service qui **signe les tokens JWT** ; la gateway les vérifie avec le même `JWT_SECRET`.

## Entités

| Entité | Champs | Règles |
|---|---|---|
| **User** | `name`, `email` (unique, minuscules), `password` (hash), `role`, `active`, `lastLoginAt` | Mot de passe haché avec **bcrypt** (jamais en clair, **jamais renvoyé**) · 8 à 72 caractères, au moins une lettre et un chiffre · une inscription crée **toujours un USER** · compte désactivé → connexion refusée (`403`) |
| **Role** | `name` (unique, majuscules), `description`, `level`, `system` | `level` = `USER`, `MODERATOR` ou `ADMIN` : c'est lui qui va dans le token · `USER`, `MODERATOR`, `ADMIN` sont des rôles **système** (créés au démarrage, ni supprimés, ni renommés) · un rôle **utilisé** ne peut être ni supprimé ni renommé |

**Pourquoi un « niveau » ?** La gateway ne connaît que trois niveaux de droits. Un ADMIN peut créer un rôle
`SUPPORT` de niveau `MODERATOR` : ses utilisateurs ont les droits d'un modérateur, et le token contient `MODERATOR`.

## Token JWT

```json
{ "sub": "<_id de l'utilisateur>", "role": "USER", "exp": 1767225600 }
```

Signé en **HS256** avec `JWT_SECRET`, valable **2 h** ([src/utils/token.js](src/utils/token.js)). Le service ne vérifie
pas les tokens : il lit l'utilisateur dans `X-User-Id` / `X-User-Role`, écrits par la gateway après vérification.

## Routes

Via la gateway (http://localhost:3000) : `/api/auth` est **public** ; `/api/users` et `/api/roles` demandent un
**token, même pour lire**.

| Méthode | Route | Qui | |
|---|---|---|---|
| POST | `/api/auth/register` | public | `{ name, email, password }` → `201 { token, user }` |
| POST | `/api/auth/login` | public | `{ email, password }` → `200 { token, user }` · `401` incorrect · `403` désactivé |
| GET / PUT | `/api/users/me` | connecté | Mon profil · changer `name`, ou `password` avec `currentPassword` |
| GET / POST | `/api/users` | ADMIN | Liste (`q`, `role`, `active`, `page`, `limit`) · créer avec un rôle |
| GET / PUT / DELETE | `/api/users/:id` | ADMIN | Détail · modifier (`name`, `email`, `role`, `active`, `password`) · supprimer |
| GET | `/api/roles`, `/api/roles/:id` | connecté | Rôles, avec le nombre d'utilisateurs |
| POST / PUT / DELETE | `/api/roles`, `/api/roles/:id` | ADMIN | `{ name, description, level }` |

Un ADMIN ne peut ni changer son propre rôle, ni se désactiver, ni se supprimer (`409`) : il ne perd pas ses droits par erreur.
La comparaison se fait sur l'id du compte trouvé, pas sur le texte de l'URL : son id écrit en MAJUSCULES
(MongoDB le lit comme le même id) donne aussi `409`.

**Sécurité** : même message pour un email inconnu et un mauvais mot de passe (on ne révèle pas quels comptes
existent) · `email` / `password` doivent être du texte (un `{ "$ne": null }` serait une injection MongoDB → `400`) ·
paramètres d'URL non textuels refusés (`400`).

## Premier administrateur

Une inscription crée toujours un `USER` : le premier ADMIN est créé par un script (il donne aussi le rôle ADMIN
à un compte existant, et remplace alors son mot de passe).

```bash
npm run create-admin -- admin@winl9it.tn MotDePasse1 "Admin WinL9it"        # en local
docker compose exec user-service npm run create-admin -- admin@winl9it.tn MotDePasse1 "Admin WinL9it"   # Docker
```

## Lancer

```bash
cd user-service
npm install
copy .env.example .env     # puis JWT_SECRET = celui de gateway/.env
npm run dev                # http://localhost:3001/api-docs
```

Avec Docker : `docker compose up -d --build` à la racine (MongoDB partagé `mongo`, une base par service ;
`JWT_SECRET` lu dans `gateway/.env`). Sans `JWT_SECRET` (32 caractères minimum), le service refuse de démarrer.

## Tester

Collection [postman/WinL9it-User-Service.postman_collection.json](postman/WinL9it-User-Service.postman_collection.json),
**via la gateway** (inscriptions et connexions réelles, puis suppression des comptes de test) :

```bash
cd gateway && npm install && npm run token -- --postman && cd ..
npx newman run user-service/postman/WinL9it-User-Service.postman_collection.json -g gateway/postman/tokens.postman_globals.json
```

→ 86 requêtes, **161 assertions** : inscription (toujours USER, 409, 400), connexion (token `{ sub, role, exp }`, 401,
injection), accès gateway (401 sans token même en lecture, faux `X-User-Id` ignoré, token reconnu par le Matching
Service : avis au nom du USER, création de correspondance `403`), profil, gestion ADMIN (dont l'auto-suppression avec l'id en MAJUSCULES → `409`), rôles.

## Variables (`.env`)

| Variable | En local | En Docker |
|---|---|---|
| `PORT` | `3001` | `3001` |
| `MONGO_URI` | `mongodb://localhost:27017/winl9it_user_db` | `mongodb://mongo:27017/winl9it_user_db` |
| `CONSUL_HOST` / `CONSUL_PORT` / `SERVICE_ADDRESS` | `127.0.0.1` / `8500` / `127.0.0.1` | `consul` / `8500` / `hostname` |
| `JWT_SECRET` | le même que `gateway/.env` | lu dans `gateway/.env` |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | facultatif, pour `create-admin` | — |

## Structure

```
user-service/
├── Dockerfile · .dockerignore · .env.example
├── scripts/create-admin.js        # Premier ADMIN
├── postman/                       # Collection (via la gateway)
└── src/
    ├── server.js                  # Démarrage (refus sans JWT_SECRET), rôles système, Consul, arrêt propre
    ├── app.js                     # Express, /health, routes, Swagger
    ├── config/db.js · consul.js
    ├── models/User.js · Role.js
    ├── controllers/auth · user · role
    ├── routes/auth · user · role
    ├── middlewares/identity.js    # X-User-Id / X-User-Role → 401 / 403
    └── utils/token.js · password.js · roles.js
```
