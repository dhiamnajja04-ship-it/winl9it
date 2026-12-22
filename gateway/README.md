# WinL9it — API Gateway

Point d'entrée **unique** de WinL9it (port **3000**). Responsable : **Dhia Eddine Mnajja**.
Le client n'appelle qu'une adresse ; la gateway trouve le bon microservice grâce à **Consul**
et lui transmet la requête. **Aucune adresse de service n'est écrite en dur.**

```
Client ──► Gateway :3000 ──(1) instances saines de « matching-service » ?──► Consul :8500
                       ◄──(2) [6a0ad578598e:3004, f42dfd4f3738:3004] ───────┘
                       ──(3) requête transmise à l'une d'elles (chacune son tour) ──► matching-service
```

## Fonctionnement

1. La requête arrive, par exemple `POST /api/matches`.
2. La **table des routes** ([`src/routes.js`](src/routes.js)) donne le nom du service : `/api/matches` → `matching-service`.
3. La gateway demande à Consul les instances **saines** de ce service (check `passing`).
4. Elle en choisit une **à tour de rôle** (round-robin) et lui transmet la requête telle quelle (méthode, en-têtes, corps).

| Situation | Réponse |
|---|---|
| Route inconnue | **404** |
| Aucune instance saine (service arrêté, en panne, base coupée) | **503** |
| Consul injoignable | **503** |
| Instance choisie mais injoignable (tuée brutalement) | **502** |

**Pourquoi pas de `express.json()` ?** La gateway ne lit pas le corps des requêtes : elle le transmet.
S'il était lu avant le proxy, il n'y aurait plus rien à envoyer et les POST / PUT resteraient bloqués.

## Ajouter un service

Une ligne dans [`src/routes.js`](src/routes.js) (des exemples sont en commentaire pour chaque membre) :

```js
{ prefix: '/api/users', service: 'user-service' },
```

Le service doit s'inscrire dans Consul **sous ce nom**, avec un check `/health`.

## Lancer

**Avec Docker** (à la racine du dépôt) : Consul + MongoDB + matching-service + gateway.

```bash
docker compose up -d --build
docker compose up -d --scale matching-service=2   # deux instances de matching-service
docker compose ps
docker compose logs -f gateway
docker compose down                               # arrêt, données conservées
```

Seule la gateway est publiée sur le PC (port 3000) : comme matching-service n'a pas de port fixe,
on peut en lancer plusieurs. Pour l'interface web sur le port 3004, utiliser `matching-service/`
seul (`npm run dev` ou son `docker-compose.yml`).

**En local** (Consul et les services lancés sur le PC, adresses `127.0.0.1`) :

```bash
cd gateway
npm install
copy .env.example .env      # PORT=3000, CONSUL_HOST=127.0.0.1, CONSUL_PORT=8500
npm run dev
```

## Tester

```bash
curl http://localhost:3000/health          # {"status":"UP","consul":"UP","services":{"matching-service":1}}
curl -i http://localhost:3000/api/matches  # en-tête X-Instance = instance qui a répondu

cd matching-service
npx newman run postman/WinL9it-Matching-Service.postman_collection.json -e postman/WinL9it-Local.postman_environment.json --env-var baseUrl=http://localhost:3000
```

Données de démonstration via la gateway : `PORT=3000 npm run seed` dans `matching-service/`
(PowerShell : `$env:PORT=3000; npm run seed`).

**Limite connue** : après un `docker kill`, Consul met jusqu'à 10 s (intervalle du check) à voir
que l'instance est morte ; pendant ce temps, les requêtes qui lui sont envoyées reçoivent un 502.
Un arrêt propre (`docker compose stop`) donne tout de suite un 503, car l'instance se désinscrit.

## Variables

| Variable | En local | En Docker |
|---|---|---|
| `PORT` | `3000` | `3000` |
| `CONSUL_HOST` | `127.0.0.1` | `consul` |
| `CONSUL_PORT` | `8500` | `8500` |

## Structure

```
gateway/
├── Dockerfile · .dockerignore · .env.example
└── src/
    ├── server.js          # Démarrage + arrêt propre
    ├── app.js             # /health, proxy, 404 / 502 / 503
    ├── routes.js          # Table des routes : préfixe → service Consul
    └── config/consul.js   # Instances saines + round-robin
```
