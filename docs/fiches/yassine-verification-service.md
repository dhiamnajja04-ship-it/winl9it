# Fiche de révision — Yassine Ghali · Verification Service (port 3005)

**Rôle du service** : **rendre l'objet à la bonne personne**. Le propriétaire de l'objet perdu demande la restitution
avec une preuve ; un MODERATOR ou un ADMIN la compare au détail secret, approuve ou refuse, puis confirme la remise.

**Entités** : `VerificationRequest` (correspondance, objets, demandeur, preuve, statut, décision) · `VerificationStatus`
(historique : de quel statut à quel statut, par qui, avec quel commentaire).

## Fichiers à connaître

| Fichier | Ce qu'il fait |
|---|---|
| `src/controllers/verification.controller.js` | Création (3 contrôles), lecture, preuve, suppression, **décision** (`changeStatus`), historique |
| `src/utils/services.js` · `src/config/consul.js` (`discover`) | Appels **HTTP** au Matching et au Lost Item Service ; adresse trouvée par **Consul** ; `503` s'ils ne répondent pas |
| `src/models/VerificationRequest.js` | **Index unique partiel** : une seule demande active par correspondance |
| `src/utils/workflow.js` | `EN_ATTENTE` → `APPROUVÉE` / `REFUSÉE` ; `APPROUVÉE` → `RESTITUÉE` |
| `src/messaging/events.js` · `outbox.js` | `verification.approved` / `.rejected` / `.returned`, par la boîte d'envoi |

## 5 questions probables

**1. Comment savez-vous que le demandeur est bien le propriétaire ?**
Deux niveaux. Le service **demande** au Matching Service la correspondance (elle doit être `PROPOSÉ` ou `CONFIRMÉ`),
puis au Lost Item Service l'annonce d'objet perdu : le demandeur doit en être l'**auteur**. Ensuite, un humain (le
modérateur) compare la preuve au **détail secret** de l'objet retrouvé, que le demandeur n'a jamais vu.

**2. Pourquoi des appels HTTP ici, alors que le reste passe par RabbitMQ ?**
Pour accepter ou refuser une demande, il faut une réponse **tout de suite** : c'est une lecture synchrone (HTTP,
adresse donnée par Consul). Pour prévenir les autres services d'une décision, on n'attend pas de réponse : RabbitMQ
(asynchrone, avec boîte d'envoi). Si le Matching Service est arrêté, la demande reçoit un `503` clair.

**3. Deux demandes envoyées au même instant sur la même correspondance ?**
L'index unique **partiel** `{ matchId }`, limité aux statuts `EN_ATTENTE` et `APPROUVÉE`, fait refuser la 2e par
MongoDB lui-même (`409`), même si les deux contrôles « existe-t-il déjà une demande ? » ont eu lieu en même temps.

**4. Deux modérateurs décident en même temps ?**
La mise à jour est conditionnelle : « passer à APPROUVÉE **si le statut est encore EN_ATTENTE** »
(`findOneAndUpdate`). Un seul gagne ; l'autre reçoit `409`, et un seul message part. Un modérateur ne peut pas
décider de **sa propre** demande (`403`) ; un refus exige une raison.

**5. Que se passe-t-il après l'approbation, puis la remise ?**
`verification.approved` → le Matching Service passe la correspondance à `CONFIRMÉ` (et rejette les concurrentes),
le Notification Service prévient le demandeur. `verification.returned` → correspondance `RESTITUÉ`, et les deux
annonces `FERMÉE` (chaque service a sa propre file). Chaque service ignore un message reçu deux fois.

**Tests** : 153 assertions (parcours réel jusqu'à la restitution ; commentaire trop long refusé avant d'enregistrer ;
objet remis refusé si la correspondance n'est plus `CONFIRMÉ`) + tests de concurrence, de panne de RabbitMQ et de
service arrêté.
