# Fiche de révision — Aymen Manai · Found Item Service (port 3003)

**Rôle du service** : les **annonces d'objets retrouvés**, leurs photos et leur **détail secret**. Même API que le Lost
Item Service ; chaque nouvelle annonce part au Matching Service (`found-item.created`).

**Entités** : `FoundItem` (comme LostItem + `secretDetail`) · `FoundItemMedia` (photos JPEG / PNG, 2 Mo, 5 par annonce).

## Fichiers à connaître

| Fichier | Ce qu'il fait |
|---|---|
| `src/models/FoundItem.js` | `secretDetail` obligatoire (3 à 200 caractères) avec **`select: false`** |
| `src/controllers/foundItem.controller.js` | `getOne` : le détail secret seulement pour l'auteur, MODERATOR, ADMIN ; jamais dans les listes |
| `src/messaging/events.js` | `found-item.created` construit champ par champ (sans le secret) ; `verification.returned` → `FERMÉE` |
| `src/messaging/outbox.js` | Boîte d'envoi (identique au Lost Item Service) |
| `src/controllers/media.controller.js` · `src/middlewares/upload.js` | Photos : signature du fichier, 2 Mo, 5 maximum |

## 5 questions probables

**1. Comment le détail secret reste-t-il secret ?**
Dans le modèle, `select: false` : MongoDB ne le renvoie que si on le demande (`.select('+secretDetail')`). Le détail
d'une annonce le demande, puis le **retire** si l'utilisateur n'est ni l'auteur, ni MODERATOR, ni ADMIN. Les listes,
`/mine` et la recherche `q` ne le lisent jamais ; le message `found-item.created` est construit champ par champ, sans lui.

**2. À quoi sert-il ?**
À vérifier le vrai propriétaire : quand quelqu'un demande la restitution, il décrit l'objet (la preuve) ; le
modérateur compare cette preuve au détail secret (une gravure, le fond d'écran, ce qu'il y a dans la poche…) avant
d'approuver.

**3. Comment l'auteur voit-il son secret alors que la lecture est publique ?**
Une lecture **sans** token est anonyme. Une lecture **avec** un token le fait vérifier par la gateway, qui transmet
l'utilisateur (`X-User-Id`) : le service sait alors que c'est l'auteur. Un token invalide est refusé (`401`).

**4. Pourquoi un service séparé du Lost Item Service ?**
Chaque membre a son service, sa base et son déploiement : on peut lancer, arrêter ou multiplier l'un sans l'autre.
Les deux ont la même structure (même code de photos, de boîte d'envoi, de statuts), ce qui rend le tout cohérent.

**5. Que se passe-t-il quand on supprime une annonce ?**
Ses photos sont supprimées, puis `found-item.deleted` part : le Matching Service oublie sa copie (elle ne sera plus
comparée) et rejette ses propositions encore `PROPOSÉ` ; une correspondance déjà confirmée ne change pas.

**Tests** : 143 assertions (comme le Lost Item Service + détail secret : public, autre utilisateur, auteur, MODERATOR,
listes, recherche), via la gateway.
