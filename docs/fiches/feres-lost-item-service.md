# Fiche de révision — Feres Ajili · Lost Item Service (port 3002)

**Rôle du service** : les **annonces d'objets perdus** et leurs photos. À chaque nouvelle annonce, il prévient le
Matching Service par RabbitMQ (`lost-item.created`), qui cherche tout seul les objets retrouvés qui lui ressemblent.

**Entités** : `LostItem` (titre, description, catégorie, position GPS, lieu, date, statut, auteur) · `LostItemMedia`
(photo JPEG / PNG, 2 Mo, 5 par annonce, gardée dans MongoDB).

## Fichiers à connaître

| Fichier | Ce qu'il fait |
|---|---|
| `src/controllers/lostItem.controller.js` | CRUD, recherche `q`, filtres, tri, pagination ; `loadOwnItem` : 404 / 403 avant toute modification |
| `src/controllers/media.controller.js` | Photos : type **réel** lu dans les premiers octets (signature JPEG / PNG) → `415` sinon |
| `src/middlewares/upload.js` | multer en mémoire, 2 Mo maximum → `413` |
| `src/utils/workflow.js` | Statuts `OUVERTE` ⇄ `ARCHIVÉE`, `OUVERTE` → `FERMÉE` (état final) |
| `src/messaging/outbox.js` · `src/models/OutboxMessage.js` | **Boîte d'envoi** : le message est enregistré, puis envoyé ; renvoyé toutes les 5 s si RabbitMQ est éteint |
| `src/messaging/events.js` | Ce qui est publié (`lost-item.created` / `.deleted`) et reçu (`verification.returned` → annonce fermée) |
| `src/config/rabbitmq.js` | Connexion, publication confirmée, file `lost-item-service.events` + file d'erreurs |

## 5 questions probables

**1. Comment une annonce arrive-t-elle au Matching Service ?**
À la création, le contrôleur enregistre l'annonce, puis un message `lost-item.created` dans la boîte d'envoi
(`{ id, category, description, location, date, userId }`). Le message part sur l'exchange `winl9it.events` ; la file
du Matching Service reçoit cette clé, compare l'annonce aux objets retrouvés et crée les correspondances.

**2. Et si RabbitMQ est éteint ?**
L'annonce est **quand même créée** (`201`) : le message reste dans la collection `outboxmessages` avec `sentAt = null`.
Toutes les 5 s, et dès que RabbitMQ revient, le service renvoie les messages en attente, dans l'ordre. `/health` affiche
`messagesEnAttente`. Rien n'est perdu.

**3. Comment empêchez-vous l'envoi d'un fichier dangereux ?**
Trois contrôles : multer arrête la lecture au-delà de **2 Mo** (`413`) ; on lit la **signature** du fichier (`FF D8 FF`
pour JPEG, `89 50 4E 47…` pour PNG), un texte renommé en `.jpg` est refusé (`415`) ; 5 photos au plus. L'image est
servie avec son vrai type et `X-Content-Type-Options: nosniff`.

**4. Qui peut modifier une annonce ?**
L'auteur, un MODERATOR ou un ADMIN. L'auteur est **toujours** l'utilisateur du token (`X-User-Id`) : un `userId`
envoyé dans le corps est ignoré, comme `status` (il ne change que par `PATCH …/status`). `loadOwnItem` vérifie les
droits **avant** de recevoir une photo. Une annonce `FERMÉE` ne se modifie plus (`409`).

**5. Que se passe-t-il si `verification.returned` arrive deux fois ?**
Une seule opération MongoDB : « fermer l'annonce **si elle n'est pas déjà fermée** » (`updateOne` avec
`status: { $ne: 'FERMÉE' }`). La 2e fois, rien ne change. Un message invalide va dans `lost-item-service.events.errors`
avec la raison, sans bloquer les suivants.

**Tests** : 126 assertions (création, validations, recherche, filtres, pagination, droits, statut, photos), via la gateway.
