# Scénario de démo — 5 minutes

**Avant la démo** (la veille, puis 5 minutes avant) :

```bash
docker compose up -d --build                 # 11 conteneurs « running » (docker compose ps)
node demo/seed-demo.js --reset               # données de démonstration neuves ; mot de passe affiché
```

Ouvrir **http://localhost:3000** dans le navigateur, et `demo/comptes-demo.txt` (le mot de passe de tous les comptes).
Pour changer de compte : bouton **Déconnexion** en haut à droite, puis **Connexion**.

| Compte | Rôle | Dans la démo |
|---|---|---|
| `amira@demo.winl9it.tn` | USER | a perdu son **iPhone 13 bleu** (correspondance trouvée, à demander en direct) |
| `bilel@demo.winl9it.tn` | USER | a trouvé l'iPhone et les clés |
| `salma@demo.winl9it.tn` | USER | a perdu son **portefeuille** (demande déjà en attente) |
| `youssef@demo.winl9it.tn` | USER | a perdu une **veste en jean** (sans correspondance) |
| `karim@demo.winl9it.tn` | USER | ses **clés** lui ont déjà été rendues (historique complet) |
| `moderatrice@demo.winl9it.tn` | MODERATOR | vérifie les demandes |
| `admin@demo.winl9it.tn` | ADMIN | gère les comptes et les rôles |

## Déroulé

| Temps | Qui parle | Ce qu'on montre | Ce qu'on dit |
|---|---|---|---|
| 0:00 | Dhia | Pied de page → **Documentation des API** : 6 services, « instance(s) saine(s) » | « Un seul point d'entrée, le port 3000. La gateway demande à Consul où sont les services ; chacun a sa base et son Swagger. » |
| 0:30 | Feres / Aymen | **Objets perdus**, **Objets retrouvés** : recherche, filtre catégorie | « Lecture publique, sans compte. Chaque annonce a des photos JPEG ou PNG vérifiées. » |
| 1:00 | Adem | **Connexion** d'Amira (mot de passe du fichier) : la cloche 🔔 indique 1 notification | « Le User Service vérifie le mot de passe haché avec bcrypt et signe un token JWT ; plus besoin de le coller. » |
| 1:20 | Dhia | Notification « Correspondance trouvée » → **Ouvrir** : score, 4 critères, les deux annonces | « Dès que Bilel a publié, le Matching Service a reçu l'annonce par RabbitMQ, calculé le score et prévenu les deux personnes. Amira ne voit pas le détail secret. » |
| 1:50 | Yassine | Toujours Amira : **Demander la restitution**, preuve : « Mon fond d'écran est une photo de la mer à Sidi Bou Saïd » | « Seul l'auteur de l'objet perdu peut demander : le Verification Service le vérifie auprès des autres services. » |
| 2:20 | Yassine | Déconnexion → **modératrice** → **Modération** : la preuve à côté du **détail secret** → **Approuver et fixer le rendez-vous** : lieu, date et heure | « Le détail secret n'est visible que par l'auteur et les modérateurs. La décision part par RabbitMQ. » |
| 2:50 | Yassine | Onglet **APPROUVÉE** → **Objet remis** ; onglet EN ATTENTE : la demande de Salma | « Un modérateur ne peut pas décider de sa propre demande ; deux décisions en même temps : une seule passe. » |
| 3:15 | Dhia | Déconnexion → **Amira** : notification « Demande approuvée » ; sa correspondance **RESTITUÉ** (historique), son annonce **FERMÉE** | « Un seul message, trois services mis à jour : Matching, Lost Item et Found Item. » |
| 3:45 | Feres / Aymen | Déconnexion → **Bilel** → **Publier** : « J'ai trouvé un objet », Vêtements, « Veste en jean bleu clair taille M trouvée dans le bus 20 », lieu **Ariana**, endroit précis « bus 20 », détail secret, photo | « La boîte d'envoi garde le message : si RabbitMQ était éteint, l'annonce serait quand même créée. » |
| 4:15 | Adem | Déconnexion → **Youssef** : la cloche 🔔 → « Correspondance trouvée » pour sa veste | « Quelques secondes : annonce → RabbitMQ → Matching → RabbitMQ → Notification. » |
| 4:35 | Adem | Déconnexion → **admin** → **Administration** : comptes, rôles (niveau USER / MODERATOR / ADMIN) | « Une inscription crée toujours un USER ; le premier ADMIN vient d'un script. » |
| 5:00 | | Fin | |

**S'il reste du temps** : après l'approbation, Amira et Bilel ouvrent **Messages** pour se parler et voir le rendez-vous
(la discussion n'existe qu'après l'accord du modérateur) ; la page **Statistiques** montre les chiffres du site.

## Si une question demande plus

| Question | À montrer |
|---|---|
| « Et si RabbitMQ tombe ? » | `docker compose stop rabbitmq` → publier une annonce (201) → `docker compose start rabbitmq` → la correspondance arrive (quelques secondes) |
| « Et si un service tombe ? » | `docker compose stop matching-service` → http://localhost:3000/health : 0 instance ; la liste des correspondances répond 503 ; `docker compose start matching-service` |
| « Plusieurs instances ? » | `docker compose up -d --scale matching-service=2` → `/health` : 2 instances ; en-tête `X-Instance` différent d'une requête à l'autre |
| « Les messages invalides ? » | http://localhost:15672 → files `…errors` : chaque message refusé avec sa raison (`x-error`) |
| « Les tests ? » | `cd tests && npm run all` : tableau des collections (1054 assertions) |

Les correspondances `DEMO-…` visibles dans la vue modérateur viennent des données d'exemple du Matching Service
(`npm run seed`) : elles ne sont liées à aucune annonce réelle (« Annonce inconnue »).
