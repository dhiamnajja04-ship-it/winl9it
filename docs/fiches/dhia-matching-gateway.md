# Fiche de révision — Dhia Mnajja · Matching Service (3004) et API Gateway (3000)

**Matching Service** : les **correspondances** entre objets perdus et retrouvés. À chaque annonce reçue par RabbitMQ,
il compare, calcule un score sur 4 critères et crée une proposition si le score atteint 50 et si les descriptions ont au moins un mot commun ; il gère aussi les avis
et les publications. **API Gateway** : le **point d'entrée unique** (et l'interface), qui contrôle chaque requête et
trouve le bon service grâce à Consul.

## Fichiers à connaître

| Fichier | Ce qu'il fait |
|---|---|
| `matching-service/src/utils/semantic.js` | IA (éteinte par défaut) : compare le sens des descriptions, sur la machine, sans internet |
| `matching-service/src/utils/similarity.js` · `scoring.js` | Critères (mots communs, distance GPS, écart de dates) et score pondéré |
| `matching-service/src/messaging/dispatch.js` | Clé de routage → traitement (annonce créée / supprimée, demande approuvée / objet remis) |
| `matching-service/src/messaging/itemEvents.js` | Copie de l'annonce, comparaison, correspondances, `match.created` |
| `matching-service/src/utils/matchStatus.js` · `exclusivity.js` | Règles de statut, partagées par les routes HTTP et RabbitMQ ; un objet dans une seule correspondance confirmée |
| `gateway/src/app.js` | L'ordre des contrôles : journal → 429 → route → JWT → rôle → Consul → proxy |
| `gateway/src/routes.js` · `middlewares/auth.js` | Accès par route (`public`, `read`, `private`) ; JWT HS256 ; en-têtes d'identité |
| `gateway/src/config/consul.js` | Instances **saines** d'un service, chacune à son tour (round-robin) |
| `gateway/public/` | Interface unique, sans framework ; `js/ui.js` échappe tout ce qui est affiché |

## 5 questions probables

**1. Comment le score est-il calculé ?**
Quatre critères sur 100 : catégorie (30 %), description (30 % : mots communs, sans les mots vides ni les accents), lieu
(20 % : distance GPS, formule de Haversine) et date (20 % : écart en jours). Le score est la moyenne pondérée. Seuil :
50 (`MATCH_THRESHOLD`). On ne compare que les objets de l'autre type et de la même catégorie.
Et au moins **un mot commun** : comme seule la même catégorie est comparée, elle donne toujours ses 30 points ; sans
cette règle, un appareil photo et un iPhone proches dans le temps et l'espace dépassaient 50 sans un seul mot commun.

**2. Comment la gateway trouve-t-elle un service ?**
Elle demande à Consul les instances **saines** (check `/health` toutes les 10 s) et en choisit une à tour de rôle.
Aucune adresse n'est écrite en dur. Aucune instance saine → `503` ; instance choisie mais morte → `502`. Avec
`--scale matching-service=2`, les requêtes sont réparties (en-tête `X-Instance`).

**3. Comment la gateway protège-t-elle les services ?**
Limite par IP (`429`), et 10 connexions **ratées** par 15 min sur `/api/auth/login` (`429`, contre la devinette de
mots de passe) ; JWT HS256 (algorithme imposé, `exp` obligatoire) selon l'accès de la route ; rôles (`403`
pour créer ou décider d'une correspondance, ou décider d'une demande) ; elle **supprime** les `X-User-*` du client et les réécrit depuis
le token ; elle ne transmet pas `Authorization` ; chemin avec `//`, `\` ou `%5C` refusé (le proxy les change en `/` :
la règle des rôles serait contournée). Le Matching Service revérifie le rôle, et cache les **brouillons** à tous
sauf leur auteur, `MODERATOR` et `ADMIN` (`404`) : un visiteur reçoit `X-User-Role: ANONYMOUS` de la gateway. Seul son port est ouvert au réseau.

**4. Et si un message arrive deux fois, ou deux instances traitent en même temps ?**
La file est **partagée** : chaque message va à une seule instance, `ack` seulement après le traitement. Les index
uniques (copie `type + itemId`, paire `lostItemId + foundItemId`) empêchent les doublons ; « approuvée » sur une
correspondance déjà `CONFIRMÉ` ne fait rien. Message invalide → file d'erreurs avec la raison ; MongoDB coupé → le
message est remis dans la file.

**5. Pourquoi l'interface est-elle servie par la gateway ?**
Une seule adresse, même origine que l'API (pas de CORS), et le token reste dans `sessionStorage` (l'onglet). Le rôle
lu dans le token ne sert qu'à afficher le bon menu : ce sont la gateway et les services qui décident. Toutes les
valeurs affichées sont échappées : un titre contenant du HTML s'affiche comme du texte.

**Tests** : Matching 172 (sur 3004 et via 3000) + corrections 103 ; sécurité de la gateway 99 + chemins « \ » 7 + 429 + connexions ratées 21 + 503 ; parcours
complet 58 ; interface dans Edge 26.
