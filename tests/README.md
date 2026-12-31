# Tests de WinL9it

Tous les tests passent **par la gateway** (http://localhost:3000), comme l'interface : la pile Docker doit tourner.
Chaque collection crée ses propres comptes et annonces (adresses `@test.tn`) et les supprime à la fin.

## Préparer (une fois)

```bash
docker compose up -d --build               # à la racine
cd gateway && npm install && npm run token -- --postman   # tokens de test (USER, MODERATOR, ADMIN…), valables 2 h
cd ../tests && npm install                 # newman et playwright-core
```

Les tokens de test sont signés avec le `JWT_SECRET` de `gateway/.env` : ils servent pour les rôles MODERATOR et ADMIN
sans créer de compte. Les tests d'inscription et de connexion utilisent de vrais comptes du User Service.

## Tout lancer

```bash
npm run all          # les 10 collections et le script des chemins avec « \ », via http://localhost:3000, puis un tableau
npm run ia           # règles autour de l'IA du Matching Service, avec un faux modèle (sans Docker)
npm run interface    # le parcours complet dans Microsoft Edge (captures dans interface/captures/)
```

⚠️ La gateway bloque une IP après **10 connexions ratées en 15 minutes** (`LOGIN_LIMIT_MAX`), et la collection User
en fait 7 exprès (mauvais mot de passe…). Pour relancer la batterie moins de 15 minutes après : `docker compose restart
gateway` (les compteurs sont en mémoire), ou monter `LOGIN_LIMIT_MAX` dans `gateway/.env` le temps des tests puis remettre 10.

| Collection | Fichier | Assertions |
|---|---|---|
| User Service | `user-service/postman/` | 161 |
| Lost Item Service | `lost-item-service/postman/` | 126 |
| Found Item Service | `found-item-service/postman/` | 143 |
| Verification Service | `verification-service/postman/` | 153 |
| Rendez-vous et discussion | `verification-service/postman/WinL9it-Discussion…` | 72 |
| Notification Service | `notification-service/postman/` | 75 |
| Matching Service | `matching-service/postman/WinL9it-Matching-Service…` | 172 |
| Corrections de la revue de code | `matching-service/postman/…-Revue…` | 103 |
| Sécurité de la gateway (dossiers 1 à 5, 8) | `gateway/postman/` | 99 |
| Chemins avec « \ » (newman ne sait pas les envoyer) | [`securite/antislash.test.js`](securite/antislash.test.js) | 7 |
| **Parcours complet** | [`parcours/`](parcours/) | 58 |
| Interface (Edge) | [`interface/interface.test.js`](interface/interface.test.js) | 26 vérifications (dont « Annuler » n'envoie rien) |
| Interface sans navigateur | [`controle/interface.test.js`](controle/interface.test.js) (`node --test`, depuis la racine) | 6 tests |
| IA du Matching Service (faux modèle) | [`ia/semantic.test.js`](ia/semantic.test.js) (`npm run ia`) | 6 tests |

Une seule collection : `npx newman run <collection> -g gateway/postman/tokens.postman_globals.json` **depuis la racine**
(les photos de test sont dans [`files/`](files/) : `photo.jpg`, `photo.png`, `faux.jpg` → 415, `trop-gros.jpg` → 413).

## Le parcours complet

[`parcours/WinL9it-Parcours.postman_collection.json`](parcours/WinL9it-Parcours.postman_collection.json) :
inscription → connexion → objet perdu (+ photo) → objet retrouvé (+ photo, détail secret) → **correspondance
automatique** → **notifications** aux deux personnes → demande de restitution → la modératrice compare la preuve au
détail secret → **approbation** (correspondance `CONFIRMÉ`, notification) → **objet remis** (correspondance
`RESTITUÉ`, les deux annonces `FERMÉE`) → historique. Les effets RabbitMQ sont attendus : la requête est répétée toutes
les 0,4 s (20 s au plus) jusqu'au résultat.

## Tests qui demandent de changer la configuration

| Test | Comment |
|---|---|
| **429 à la connexion** (connexions ratées) | `docker compose restart gateway` (compteurs à zéro), puis `npx newman run gateway/postman/WinL9it-Gateway-Securite.postman_collection.json -g gateway/postman/tokens.postman_globals.json --folder "9. Connexions ratées (429) — juste après docker compose restart gateway"` ; relancer la gateway ensuite |
| **429** (limite de requêtes) | mettre `RATE_LIMIT_MAX=5` dans `gateway/.env`, `docker compose up -d gateway`, puis `npx newman run gateway/postman/WinL9it-Gateway-Securite.postman_collection.json -g gateway/postman/tokens.postman_globals.json --folder "6. Limite de requêtes (429) — RATE_LIMIT_MAX bas"` ; remettre 500 |
| **503** (service arrêté) | `docker compose stop matching-service`, puis le dossier `"7. Service arrêté (503) — matching-service arrêté"` ; `docker compose start matching-service` |
| **Matching Service seul (3004)** | dans `matching-service/`, avec le MongoDB local : `CONSUL_PORT=8599 RABBITMQ_URL=amqp://localhost:5699 npm start` (adresses volontairement injoignables : le service ne rejoint ni le registre ni la file RabbitMQ de la pile Docker), puis `npm run all:3004`, ou les deux collections Matching avec `-e matching-service/postman/WinL9it-Local.postman_environment.json` et sans tokens |

## RabbitMQ

`npm run simulate -- <scénario>` dans `matching-service/` publie des annonces de test (`match`, `faible`, `doublon`,
`invalide`, `lot 10`) : voir [matching-service/README.md](../matching-service/README.md). Les collections Verification,
Notification et Parcours vérifient les effets des événements de bout en bout (correspondance, notifications,
`CONFIRMÉ`, `RESTITUÉ`, annonces fermées). Les messages invalides sont visibles dans les files `<service>.errors`
(http://localhost:15672).
