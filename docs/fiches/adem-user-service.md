# Fiche de révision — Adem Nekaies · User Service (port 3001)

**Rôle du service** : savoir **qui** est l'utilisateur. Inscription, connexion, profil ; l'ADMIN gère les comptes et les
rôles. C'est le seul service qui **signe** les tokens JWT ; la gateway les vérifie avec le même `JWT_SECRET`.

**Entités** : `User` (nom, email unique, hash du mot de passe, rôle, actif, dernière connexion) · `Role` (nom, description,
**niveau** USER / MODERATOR / ADMIN, système ou non).

## Fichiers à connaître

| Fichier | Ce qu'il fait |
|---|---|
| `src/models/User.js` | Hash **bcrypt** juste avant l'enregistrement (`pre('save')`), `select: false` et `toJSON` : le mot de passe n'est jamais renvoyé |
| `src/controllers/auth.controller.js` | Inscription (toujours `USER`), connexion (même message si l'email ou le mot de passe est faux ; email et mot de passe doivent être du texte) |
| `src/utils/token.js` | Le token : `{ sub, role, exp }`, HS256, 2 h |
| `src/controllers/user.controller.js` | Profil (`/me`) et gestion ADMIN ; un ADMIN ne peut ni se supprimer, ni se désactiver, ni changer son rôle |
| `src/controllers/role.controller.js` · `src/utils/roles.js` | Rôles ; les 3 rôles système sont recréés au démarrage et protégés |
| `src/middlewares/identity.js` | Lit l'utilisateur dans `X-User-Id` / `X-User-Role` (écrits par la gateway) → `401` / `403` |
| `scripts/create-admin.js` | Crée le premier ADMIN (ou promeut un compte) |

## 5 questions probables

**1. Comment protégez-vous les mots de passe ?**
On ne garde qu'un **hash bcrypt** (coût 10), calculé dans `pre('save')` du modèle. À la connexion, `bcrypt.compare`
compare le mot de passe tapé au hash. Le champ a `select: false` (MongoDB ne le renvoie pas) et `toJSON` le retire :
il n'apparaît dans aucune réponse. Règle : 8 à 72 caractères, une lettre et un chiffre.

**2. Qui vérifie le token, et comment les autres services savent-ils qui je suis ?**
Le User Service **signe** le token ; la **gateway** le vérifie (signature HS256, algorithme imposé, `exp` obligatoire).
Elle supprime les en-têtes `X-User-Id` / `X-User-Role` du client et les réécrit à partir du token. Les services lisent
ces en-têtes, jamais le corps de la requête : personne ne peut se faire passer pour un autre.

**3. Comment obtient-on un ADMIN si l'inscription crée toujours un USER ?**
Le champ `role` envoyé à l'inscription est ignoré. Le premier ADMIN est créé par un script lancé sur le serveur :
`docker compose exec user-service npm run create-admin -- email motDePasse "Nom"`. Ensuite, un ADMIN peut créer des
comptes avec n'importe quel rôle depuis l'interface d'administration.

**4. Pourquoi le même message pour « email inconnu » et « mauvais mot de passe » ?**
Pour ne pas révéler quels comptes existent. Et on vérifie que `email` et `password` sont du **texte** : un objet comme
`{ "$ne": null }` deviendrait un opérateur MongoDB et pourrait trouver un compte sans mot de passe (injection NoSQL).

**5. À quoi sert le « niveau » d'un rôle ?**
La gateway ne connaît que trois niveaux de droits. Un ADMIN peut créer un rôle `SUPPORT` de niveau `MODERATOR` : le
token contient alors `MODERATOR`. Les rôles système ne peuvent être ni supprimés ni renommés ; un rôle encore
attribué ne peut pas être supprimé (`409`).

**Tests** : 161 assertions (inscription, connexion, injection, profil, gestion ADMIN, rôles), via la gateway.

**Piège corrigé** : « un ADMIN ne se supprime pas » comparait le texte de l'URL avec l'id du token. Avec l'id en
MAJUSCULES, le texte différait mais MongoDB trouvait le même compte : l'ADMIN se supprimait. On compare maintenant
l'id du compte trouvé (`String(user._id)`), comme pour « changer son rôle » et « se désactiver ».
