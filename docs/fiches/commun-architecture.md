# Fiche commune — architecture, RabbitMQ, Docker, Notification Service

À connaître par **tout le monde** : le prof peut poser ces questions à n'importe quel membre.

## Le parcours en une phrase

Amira publie son téléphone perdu, Bilel le téléphone trouvé (avec un détail secret) → le Matching Service les compare
et crée une correspondance → le Notification Service prévient les deux → Amira demande la restitution avec une preuve
→ la modératrice compare la preuve au détail secret et approuve → la correspondance passe à `CONFIRMÉ` → l'objet est
remis : correspondance `RESTITUÉ`, les deux annonces `FERMÉE`.

## Notification Service (partagé, port 3006)

Il **reçoit seulement** des événements RabbitMQ (`match.created`, `verification.approved`, `verification.rejected`) et
crée une notification par destinataire. Chacun ne voit que les siennes, même un ADMIN (`404` pour celles des autres).
Index unique `{ userId, key }` (`key` = l'événement d'origine) + création « si elle n'existe pas » (`upsert`) : un message
reçu deux fois ne crée qu'une notification. Pas d'e-mail : l'interface affiche un badge 🔔 des non lues.

## 5 questions probables

**1. Pourquoi des microservices plutôt qu'une seule application ?**
Chaque service a **sa base**, son port, son déploiement : on le développe, le teste, le redémarre ou le multiplie sans
toucher aux autres. Un service ne lit jamais la base d'un autre : il lui demande (HTTP) ou reçoit ses événements
(RabbitMQ). Contrepartie : plus de pièces à faire tourner, d'où Docker Compose.

**2. À quoi servent Consul et le check `/health` ?**
Chaque service s'inscrit dans Consul au démarrage et se désinscrit à l'arrêt ; Consul appelle `/health` toutes les
10 s (200 si MongoDB répond). La gateway ne connaît donc aucune adresse : elle demande « où sont les instances saines de
`lost-item-service` ? ». Une instance en panne n'est plus utilisée, puis est retirée après 1 minute.

**3. Comment RabbitMQ est-il organisé ?**
Un exchange `winl9it.events` de type **topic** ; chaque service consommateur a **sa** file durable, liée aux clés qui
l'intéressent (`verification.returned` arrive dans trois files : Matching, Lost Item, Found Item). Messages persistants,
`ack` après le traitement, file `…errors` pour les messages invalides (avec la raison).

**4. Que se passe-t-il si RabbitMQ tombe ?**
Les actions continuent de réussir : chaque service publie par une **boîte d'envoi** (le message est d'abord enregistré
dans sa base, puis envoyé ; nouvel essai toutes les 5 s). Les services se reconnectent seuls ; les messages en attente
partent au retour, et les messages non confirmés (`ack`) sont redonnés par RabbitMQ.

**5. Comment la pile est-elle lancée, et qu'est-ce qui est exposé ?**
`docker compose up -d --build` : Consul, deux MongoDB (un pour le Matching Service, un partagé par les autres avec une
base par service), RabbitMQ, les 6 services et la gateway, sur un réseau Docker privé. **Seul le port 3000** est ouvert
au réseau ; les autres sont réservés au PC (`127.0.0.1`). Les secrets (`JWT_SECRET`, mot de passe RabbitMQ) sont dans
des fichiers `.env`, jamais dans Git ; sans eux, la pile refuse de démarrer.

**Pour la démo** : [DEMO.md](../DEMO.md). **Contrats** : [CONTRATS.md](../CONTRATS.md).
