# Backend - Plateforme des locaux municipaux

API Express/MySQL du backend permettant de gérer les arrondissements, les locaux municipaux, les commerçants, les demandes d'attribution, les baux, les signatures, la messagerie municipale et les rappels d'échéance.

L'architecture cible multi-tenant et la trajectoire de transition sont décrites dans [`../ARCHITECTURE.md`](../ARCHITECTURE.md). Ce document décrit l'organisation visée ; le backend actuel reste une application mono-commune.

## Vue d'ensemble

- Serveur : Express 5
- Base de données : MySQL via `mysql2`
- Authentification : JWT access/refresh
- Hachage des mots de passe : bcryptjs
- Téléversement : Multer
- Planification : Node-Cron
- Documents : PDFKit
- Format des réponses : JSON
- Préfixe actif : `/api/v1`
- Front-end autorisé par CORS : `http://localhost:5173`

## Lancement

```bash
cd backend
npm install
npm start
```

Le serveur utilise `PORT` ou le port `5000`. Le fichier `backend/.env` est chargé relativement à `server.js`, quel que soit le dossier depuis lequel le serveur est lancé. Les variables déjà définies dans l'environnement du processus restent prioritaires ; le serveur avertit si `STRIPE_SECRET_KEY` masque la valeur du fichier. `npm test` exécute les tests Node.js du dossier `test/`.

Variables d'environnement attendues :

```env
PORT=5000
DB_HOST=localhost
DB_USER=municipal_app
DB_PASSWORD=change-me-locally
DB_NAME=db_locaux_municipaux
JWT_ACCESS_SECRET=secret-access
JWT_REFRESH_SECRET=secret-refresh
```

Démarrage direct :

```bash
npm start
```

## Architecture

```text
backend/
├── server.js
├── package.json
├── migrations/
├── uploads/
├── private_uploads/
└── src/
    ├── config/
    ├── controllers/
    ├── middlewares/
    ├── models/
    ├── routes/
    ├── services/
    ├── uploads/
    └── utils/
```

La persistance est principalement directe : les contrôleurs exécutent des requêtes SQL avec le pool MySQL. Il n'y a pas de couche ORM active.

## Point d'entrée

`server.js` :

- charge `backend/.env` relativement à `server.js`
- vérifie la connexion MySQL avant d'accepter des requêtes
- configure Express et CORS
- limite les corps JSON à 2 Mo
- sert `uploads/` sur `/uploads`
- monte les routes API
- lance les planificateurs de rappels après vérification de la base
- expose `GET /api/v1` pour tester l'API

## Base de données

`src/config/db.js` crée un pool MySQL Promise. `DB_USER`, `DB_NAME` et `DB_PASSWORD` doivent être définies explicitement ; aucun compte `root` ni mot de passe vide n'est choisi par défaut. En production, `DB_HOST` doit également être défini et `DB_PASSWORD` ne peut pas être vide.

| Variable | Règle |
|---|---|
| `DB_HOST` | `localhost` hors production ; obligatoire en production |
| `DB_USER` | Obligatoire, sans compte par défaut |
| `DB_PASSWORD` | Variable obligatoire ; vide autorisé uniquement hors production |
| `DB_NAME` | Obligatoire, sans base par défaut |

Le pool est créé sans connexion implicite à l'import. Au démarrage, le serveur exécute `SELECT 1` ; en cas d'échec, il ne commence pas à écouter et n'active pas les planificateurs.

### Migrations

Le runner `npm run migrate -- YYYYMMDD_description.sql` applique uniquement le fichier explicitement nommé, enregistre son checksum dans `schema_migrations` et refuse de rejouer un fichier dont le contenu a changé. Il ne parcourt pas et ne rejoue pas automatiquement les migrations historiques ; leur état doit être établi avant tout usage sur une base existante. Les opérations purement DML doivent être idempotentes ; les DDL MySQL peuvent valider implicitement des étapes. En cas d'échec partiel d'un DDL, inspecter l'état et créer une migration corrective au lieu de relancer aveuglément le même fichier.

L'ordre prévu est `20261226_create_tenant_identity_foundation.sql`, puis `20261226_backfill_tenant_identity.sql`, puis `20261226_tenantize_geography_locals.sql`, puis `20261227_tenantize_allocations.sql`. Ne pas les appliquer à une base existante avant d'avoir vérifié le schéma réel et répété le backfill ; le runner permet de tracer une application mais ne remplace pas la validation du plan de migration.

`npm run tenant:preflight` est une inspection en lecture seule des tables, moteurs, colonnes `tenant_id` et colonnes source requises par le backfill des comptes dans la base sélectionnée. Elle n'affiche pas de valeurs métier et ne remplace pas l'audit des relations ou des orphelins.

## Rôles réellement utilisés

### Super-Admin

Le rôle technique est `SUPER_ADMIN`.

Il dispose de l'accès global et peut notamment :

- gérer les arrondissements
- gérer les utilisateurs
- créer, modifier et supprimer les agents municipaux
- gérer les locaux
- consulter toutes les demandes
- approuver ou refuser les demandes locales
- créer, modifier, supprimer ou résilier les baux
- gérer les modèles de contrats
- signer les baux administrativement
- émettre des avis d'échéance et consulter/exporter le registre des paiements
- envoyer des messages aux commerçants
- archiver, restaurer, purger ou supprimer définitivement les commerçants

Il n'y a pas de rôle `ADMIN` dans l'application.

### Agent municipal

Le rôle technique est `AGENT_MUNICIPAL`.

Il est associé à un arrondissement dans `roles_geolocalises` et dans `entites.arrondissement_id`.

Ses accès sont géographiquement limités aux ressources de son arrondissement :

- consulter les locaux, demandes et baux de son arrondissement, y compris les informations de contact des commerçants et les détails des contrats
- créer un bail à partir d'une demande approuvée de son arrondissement
- modifier les dates d'un bail non signé de son arrondissement
- supprimer un brouillon non signé de son arrondissement
- consulter les modèles de contrats
- instruire une demande en ajoutant un avis consultatif, des notes internes, en vérifiant les pièces ou en demandant un complément au commerçant
- consulter un tableau de bord de son arrondissement, relancer les signatures avec des messages prédéfinis et joindre des annexes au dossier du bail
- consigner des états des lieux avec photos, signaler des anomalies et soumettre des propositions de résiliation ou de modification d'un local au Super-Admin
- demander une mise en maintenance uniquement si aucun bail ouvert ni aucune demande approuvée ne réserve le local
- envoyer des avis à partir de modèles approuvés et exporter les rapports de son arrondissement en CSV
- consulter et modifier ses propres coordonnées et sa photo de profil ; son rôle et son arrondissement restent non modifiables

Limites vérifiées dans le code :

- l'agent ne peut pas créer, modifier ou supprimer un local municipal ; ces trois opérations sont réservées aux listes contenant `SUPER_ADMIN`
- l'agent ne peut pas approuver ou refuser une demande locale ; cette décision est réservée à `SUPER_ADMIN`
- l'agent ne peut pas exécuter une résiliation ni appliquer une modification de local ; il soumet une proposition que le Super-Admin doit décider
- l'agent ne peut pas signer un bail, gérer les comptes utilisateurs, envoyer des messages libres ou modifier les modèles de contrats
- les dates d'un bail ne peuvent plus être modifiées après l'enregistrement de l'une des signatures
- la suppression est bloquée pour un bail actif, résilié ou portant déjà une signature
- le loyer du bail est repris de la fiche du local et ne peut pas être fourni ou modifié dans le formulaire de bail

Lors de l'affectation ou du retrait d'un arrondissement, les autres sessions sont invalidées si nécessaire.

Les nouveaux accès sont définis dans une matrice centralisée (`src/middlewares/accessControl.js`), puis les contrôleurs filtrent les données par l'arrondissement issu du JWT dans leurs requêtes SQL. Les actions d'écriture de l'agent sont conservées dans `municipal_agent_audit_log` avec auteur, date et données avant/après. Les avis d'instruction sont consultatifs ; le complément demandé est un indicateur sur la demande, pas un statut supplémentaire.

Les avis d'échéance sont émis par le Super-Admin. Les montants des charges et taxes ne provenant d'aucune donnée existante, ils sont saisis manuellement pour chaque bail actif.

Ces permissions décrivent uniquement le comportement technique de l'application. Elles ne constituent pas une validation des pouvoirs légaux de l'agent ; la liste doit être relue par la mairie ou l'encadrant.

### Commerçant

Le rôle technique est `COMMERCANT`.

Il peut :

- consulter son tableau de bord
- consulter les locaux disponibles
- créer une demande de local
- mettre à jour sa fiche publique
- remplacer son logo et sa galerie
- signer son bail après la signature du Super-Admin
- lire ses messages municipaux
- marquer ses messages comme lus
- télécharger les pièces jointes auxquelles il est autorisé à accéder
- consulter ses avis d'échéance, payer par carte et télécharger les quittances

### Types d'entités

La migration récente définit les types `COMMERCANT`, `ARTISAN`, `ASSOCIATION` et `AGENT_MUNICIPAL`. Le type d'entité et le rôle géolocalisé sont deux informations distinctes :

- `entites.type_entite` décrit le type de compte
- `roles_geolocalises.role` porte le rôle utilisé par l'autorisation
- `roles_geolocalises.arrondissement_id` porte l'affectation géographique

Le Super-Admin est reconnu principalement par `roles_geolocalises.role = 'SUPER_ADMIN'`.

## Valeur résiduelle `ADMIN`

Certaines routes utilisent encore la chaîne `ADMIN` dans leurs listes autorisées :

- profils d'authentification
- gestion des locaux
- modèles de contrats
- création/modification/suppression de baux
- consultation des demandes

Cette chaîne ne représente aucun rôle réel, aucune création de compte dédiée et aucun utilisateur applicatif. Les propriétaires actuels des capacités sont le **Super-Admin** et, dans les limites décrites, l'**agent municipal**.

Ces références résiduelles doivent être retirées du code lors d'une prochaine mise à jour des routes.

## Middlewares

### `authMiddleware.js`

`verifyToken` :

- lit le Bearer token JWT
- vérifie `JWT_ACCESS_SECRET`
- recharge le statut, le rôle et l'arrondissement depuis MySQL
- refuse les comptes archivés ou inexistants
- exige un arrondissement pour les agents municipaux
- refuse un token dont le rôle ou l'arrondissement a changé
- ajoute les informations actuelles à `req.user`

`checkRoleAndGeo` :

- vérifie les rôles autorisés
- donne un accès global au Super-Admin
- limite les agents municipaux à l'arrondissement ciblé

### `roleMiddleware.js`

Reproduit le contrôle des rôles et de la géolocalisation. Il est utilisé notamment par les routes commerçant et bail.

### `upload.js`

- stockage dans `backend/uploads`
- création automatique du dossier
- images uniquement
- 5 Mo maximum par fichier
- nom unique avec horodatage

### `messageUpload.js`

- stockage dans `backend/private_uploads`
- jusqu'à cinq fichiers
- 10 Mo maximum par fichier
- PDF, Word, Excel, ODT, ODS, TXT, PNG, JPG et JPEG

### Fichiers actuellement vides

- `errorHandler.js`
- `scopeMiddleware.js`

## Routes montées

| Préfixe | Route |
|---|---|
| `/api/v1/arrondissements` | Arrondissements |
| `/api/v1/auth` | Authentification et profil |
| `/api/v1/locaux` | Locaux municipaux |
| `/api/v1/utilisateurs` | Utilisateurs et agents |
| `/api/v1/commercant` | Commerçant |
| `/api/v1/messagerie` | Messagerie municipale |
| `/api/v1/agent` | Instruction, suivi, terrain, propositions, notifications et rapports de l'agent |
| `/api/v1/baux` | Baux et contrats types |
| `/api/v1/paiements` | Avis d'échéance, paiements Stripe, quittances et export financier |

`GET /api/v1` retourne une réponse de test lorsque le serveur est actif.

## Module de paiement

Exécuter `migrations/20261216_create_payment_module.sql` sur la base de données avant de démarrer le serveur. Le module utilise les tables dédiées `avis_echeance` et `paiements_en_ligne` afin de ne pas entrer en conflit avec les anciennes tables `factures` et `paiements`.

Variables d'environnement à ajouter pour activer le paiement par carte et les relances :

```env
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
FRONTEND_URL=http://localhost:5173
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=
```

Configurer dans Stripe le webhook `POST /api/v1/paiements/webhook` pour l'événement `checkout.session.completed` (et `checkout.session.async_payment_succeeded` si les moyens asynchrones sont activés). Le parcours actuel ne propose que la carte bancaire. La confirmation est exclusivement enregistrée après validation de la signature du webhook ; la quittance PDF est conservée dans `private_uploads/receipts` et accessible au seul commerçant concerné.

Les relances e-mail des factures impayées sont exécutées chaque jour à 08:00 (heure de Libreville). Elles nécessitent une configuration SMTP valide. Les exports utilisent un CSV UTF-8 compatible avec les tableurs.

Routes principales :

- `GET /paiements/factures` : avis de l'utilisateur commerçant connecté
- `POST /paiements/:id/checkout` : création/réutilisation du paiement sécurisé
- `GET /paiements/:id/quittance` : téléchargement protégé de la quittance
- `GET /paiements/admin/factures` : registre pour le Super-Admin
- `POST /paiements/admin/factures` : émission d'un avis sur un bail actif
- `GET /paiements/admin/factures/export.csv` : export du registre

## Authentification

Fichier : `src/routes/authRoutes.js`

- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/heartbeat`
- `POST /auth/logout`
- `GET /auth/profile`
- `PUT /auth/profile`

Points d'attention :

- l'inscription publique crée un commerçant
- la connexion génère un access token d'une heure et un refresh token de sept jours
- les refresh tokens sont enregistrés dans `roles_geolocalises`
- le logout révoque le refresh token
- heartbeat met `is_online` à jour
- les comptes archivés ne peuvent pas se connecter ni renouveler leur session
- le profil accepte une photo image
- le login contient une réparation automatique locale du mot de passe du compte Super-Admin de test

## Arrondissements

Fichier : `src/routes/arrondissementRoutes.js`

- `GET /arrondissements`
- `GET /arrondissements/:id`
- `POST /arrondissements`
- `PUT /arrondissements/:id`
- `DELETE /arrondissements/:id`

Seules les opérations d'écriture exigent `SUPER_ADMIN`. La route par identifiant authentifie tous les rôles, mais `getArrondissementById` n'est pas exporté par le contrôleur ; cette route peut donc retourner une erreur interne.

Les arrondissements ne sont pas actuellement une collection de tenants. Ils sont un référentiel géographique utilisé comme périmètre administratif.

Les rattachements existants sont :

- chaque local municipal porte un `arrondissement_id` ;
- chaque entité porte un `arrondissement_id`, notamment les commerçants et les agents ;
- un agent municipal porte aussi son périmètre dans `roles_geolocalises.arrondissement_id` ;
- le Super-Admin peut avoir un arrondissement associé à son compte, mais ses opérations restent globales ;
- une demande est reliée à son commerçant et à son local ; son arrondissement est déduit du local.

## Locaux municipaux

Fichier : `src/routes/localRoutes.js`

- `GET /locaux`
- `GET /locaux/:id`
- `POST /locaux`
- `PUT /locaux/:id`
- `DELETE /locaux/:id`

Toutes les lectures exigent une authentification. Dans les contrôles actuels :

- le Super-Admin peut accéder globalement
- l'agent municipal est limité à son arrondissement
- les créations/modifications/suppressions incluent Super-Admin dans les routes
- une chaîne résiduelle `ADMIN` apparaît aussi dans les listes autorisées

Chaque local peut contenir :

- nom
- type
- adresse
- capacité
- arrondissement
- statut
- loyer
- longueur
- largeur
- superficie
- latitude
- longitude

La superficie est recalculée comme longueur × largeur lorsqu'elles sont fournies.

## Utilisateurs et agents

Fichier : `src/routes/userRoutes.js`

Toutes les routes sont réservées au Super-Admin :

- liste des utilisateurs
- détail d'un utilisateur
- création d'utilisateur
- création d'agent municipal
- modification d'agent municipal
- suppression d'agent municipal
- modification d'utilisateur
- archivage d'un commerçant
- désarchivage d'un commerçant
- purge des baux clôturés
- suppression définitive d'un compte archivé
- suppression générale

Gestion des agents :

- nom, prénom, email et mot de passe obligatoires
- mot de passe d'au moins huit caractères
- arrondissement obligatoire
- email unique
- transaction MySQL
- historique conservé lors de tentative de suppression
- changement d'arrondissement incompatible avec l'ancien refresh token

Gestion des commerçants :

- archive si aucun bail actif
- annule les brouillons non signés
- conserve les historiques significatifs
- supprime directement un compte sans historique
- purge seulement les baux résiliés ou expirés
- permet la restauration
- exige que tous les baux soient supprimés avant une suppression définitive

## Demandes et commerçants

Fichier : `src/routes/commercantRoutes.js`

- `GET /commercant/me`
- `GET /commercant/demandes-locaux/locaux-disponibles`
- `POST /commercant/demandes-locaux`
- `GET /commercant/demandes-locaux`
- `PUT /commercant/demandes-locaux/:id/decision`
- `PUT /commercant/profil`
- `PUT /commercant/baux/:id/signature`
- `PUT /commercant/messages/:id/lu`
- `GET /commercant/messages`
- `GET /commercant/messages/unread-count`

Le tableau de bord retourne le profil, le bail actif ou en attente, et la dernière demande.

Une demande contient un local, une activité et une motivation. Elle est initialement `EN_ATTENTE`.

Le commerçant parcourt les locaux disponibles sur une carte et sous forme de fiches présentant les caractéristiques renseignées (type, adresse, dimensions, superficie, loyer, description et photos lorsqu'elles existent). Il choisit une catégorie d'activité avant de sélectionner un local compatible et reçoit une référence `DL-xxxxxx` à l'envoi. Cette référence confirme le dépôt de la demande, pas l'attribution du local. Aucun rendez-vous n'est créé automatiquement ; l'instruction, la décision municipale et la préparation du bail restent dans le circuit existant.

La compatibilité combine le type du local et les activités expressément autorisées par la mairie pour ce local. Les usages configurés peuvent restreindre les activités permises par le type, jamais les élargir. Pour les anciens locaux non configurés, l'application conserve un filtrage indicatif par type, mais le commerçant ne peut pas les choisir et l'API refuse une demande jusqu'à confirmation par un administrateur. La mairie conserve la décision finale. Avant le passage au multi-tenant, cette configuration devra être cloisonnée par tenant.

Règles métier :

- le commerçant choisit un local `DISPONIBLE` qui n'est pas déjà réservé par une demande approuvée sans bail
- la catégorie d'activité doit être à la fois autorisée pour le type du local et dans la liste des usages confirmés par la mairie ; cette vérification est répétée côté API
- un local dont les activités autorisées n'ont pas été explicitement confirmées ne peut pas être choisi tant qu'un administrateur ne l'a pas configuré
- l'activité est limitée à 150 caractères et la motivation à 3 000 caractères
- un commerçant ne peut pas avoir plusieurs demandes ouvertes
- un commerçant ne peut pas avoir simultanément un bail actif ou en attente
- un local approuvé ne peut pas être réservé simultanément à une autre demande
- seul le Super-Admin peut approuver ou refuser une demande ; un refus exige un motif
- l'approbation est refusée si le local n'est plus disponible ou fait déjà l'objet d'un bail actif/en attente ou d'une autre demande approuvée sans bail
- les agents municipaux peuvent consulter les demandes de leur arrondissement, mais ne peuvent pas les traiter

La fiche publique peut mettre à jour le téléphone, l'enseigne, les horaires, la description, le logo et les photos.

## Baux

Fichier : `src/routes/bailRoutes.js`

- `GET /baux`
- `GET /baux/contrats-types`
- `POST /baux/contrats-types`
- `PUT /baux/contrats-types/:id`
- `POST /baux`
- `PUT /baux/:id/dates`
- `PUT /baux/:id/statut`
- `DELETE /baux/:id`

Droits actuels :

- liste : Super-Admin et agent municipal
- contrats types : Super-Admin et agent municipal en lecture
- création/modification des contrats types : Super-Admin dans les routes actuelles
- création de bail : Super-Admin ou agent municipal
- modification des dates d'un bail non signé : Super-Admin ou agent municipal, dans son arrondissement
- résiliation : Super-Admin
- suppression d'un brouillon non signé : Super-Admin ou agent municipal, dans son arrondissement

Conditions de création d'un bail :

- la demande doit être approuvée et correspondre au commerçant et au local transmis
- le compte commerçant ne doit pas être archivé et le local doit être disponible et situé dans l'arrondissement de l'agent, le cas échéant
- les dates doivent être cohérentes ; le loyer doit être défini et valide sur la fiche du local
- le loyer est copié depuis le local. Le titre du contrat est limité à 200 caractères et son contenu à 50 000 caractères

La création produit un bail `EN_ATTENTE` et marque immédiatement le local `OCCUPE` afin de le réserver. Cette réservation ne signifie pas encore que le bail est officiellement actif.

Statuts utilisés :

- `EN_ATTENTE`
- `ACTIF`
- `RESILIE`
- `EXPIRE`

Workflow :

1. le commerçant choisit un local disponible, décrit son activité et envoie une demande `EN_ATTENTE`
2. le Super-Admin examine la demande et l'approuve ou la refuse ; un refus comporte un motif
3. après approbation, le Super-Admin ou l'agent municipal du secteur peut préparer le bail ; le bail passe à `EN_ATTENTE` et le local est réservé (`OCCUPE`)
4. le Super-Admin signe en premier ; le contrat est alors transmis au commerçant par messagerie
5. le commerçant titulaire signe à son tour ; l'agent municipal ne peut signer à la place d'aucune des parties
6. après les deux signatures, le bail passe à `ACTIF` et le local est officiellement attribué

Une résiliation exige un bail actif signé par les deux parties et un motif de 10 à 2 000 caractères. Elle est réservée au Super-Admin ; le local est libéré s'il ne reste aucun autre bail actif ou en attente.

Note d'interface : l'agent peut créer un bail depuis l'action générale d'attribution lorsqu'une demande approuvée est disponible, mais les actions de modification de dates et de suppression de brouillon ne sont pas affichées dans son tableau de bord. Les routes backend autorisent néanmoins ces deux opérations sous leurs contrôles de périmètre et de signature. Le contenu et le titre du contrat fournis à la création sont acceptés par l'API ; le Super-Admin doit donc vérifier le contrat avant de le signer.

## Messagerie municipale

Fichier : `src/routes/messagerieRoutes.js`

- `GET /messagerie/admin/commercants`
- `GET /messagerie/admin/messages`
- `GET /messagerie/admin/messages/unread-count`
- `POST /messagerie/admin/messages`
- `GET /messagerie/fichiers/:id`

Toutes ces routes exigeant l'envoi ou la lecture administrative utilisent `SUPER_ADMIN`.

Le Super-Admin peut :

- cibler un commerçant
- envoyer à tous les commerçants actifs
- joindre jusqu'à cinq fichiers
- suivre les destinataires
- suivre les lectures

Les types de message sont :

- `MESSAGE`
- `RAPPEL`
- `DOCUMENT`

Les pièces jointes sont autorisées pour l'expéditeur Super-Admin ou le destinataire commerçant.

## Rappels d'échéance

`src/services/bailExpiryReminderService.js` est actif.

Au démarrage et chaque jour à 08:00 dans le fuseau `Africa/Libreville` :

- les baux actifs dont la date est dépassée passent à `EXPIRE`
- les locaux n'ayant plus de bail actif/en attente redeviennent disponibles
- les baux actifs à moins de trois mois sont détectés
- un rappel unique est créé dans `bail_expiry_alerts`
- un message municipal est envoyé au commerçant
- l'envoi utilise le premier Super-Admin trouvé comme expéditeur

## Migrations SQL

Migrations présentes, à appliquer chronologiquement :

### `20261121_add_logo_url_to_entites.sql`

Ajoute `logo_url`.

### `20261124_add_dimensions_to_locaux_municipaux.sql`

Ajoute longueur, largeur et superficie.

### `20261124_add_presence_to_entites.sql`

Ajoute `is_online` et `last_seen`.

### `20261125_add_profile_photo_to_entites.sql`

Ajoute `profile_photo_url`.

### `20261125_create_local_applications.sql`

Crée `demandes_locaux` et le lien `demande_local_id` dans les baux.

### `20261125_create_municipal_messaging.sql`

Crée les tables des messages, destinataires et pièces jointes.

### `20261125_update_bail_signature_workflow.sql`

Ajoute les signatures, le signataire administrateur, le motif de résiliation, les données de contrat et le lien bail/message.

### `20261127_create_bail_expiry_alerts.sql`

Crée les alertes uniques de rappel d'échéance.

### `20261128_add_merchant_archiving.sql`

Ajoute `archived_at`.

### `20261129_add_municipal_agent_entity_type.sql`

Ajoute le type d'entité `AGENT_MUNICIPAL` à l'ENUM existant.

Cette migration ne crée pas de compte Super-Admin ni de rôle `ADMIN`.

### `20261211_add_municipal_agent_capabilities.sql`

Ajoute les avis et notes d'instruction, les indicateurs de complément, les pièces privées, les états des lieux, les signalements, les propositions à valider, les notifications, le journal d'audit et les champs de description/photos des locaux. Elle élargit également le champ du statut des locaux pour prendre en charge `MAINTENANCE`.

Appliquer cette migration avant de déployer le backend et le frontend mis à jour.

### `20261222_add_activity_category_to_local_demands.sql`

Ajoute la catégorie d'activité aux demandes de locaux. Appliquer cette migration avant d'utiliser le nouveau formulaire de demande.

### `20261223_add_allowed_activities_to_locals.sql`

Ajoute la liste JSON des activités autorisées par local. Après migration, les usages des locaux existants restent provisoires jusqu'à ce qu'un administrateur les confirme dans la gestion des locaux.

### `20261226_create_tenant_identity_foundation.sql`

Prépare les tables `communes`, `users` et `tenant_memberships` et enregistre Libreville comme premier tenant. Cette migration est un brouillon de fondation : elle ne copie pas les comptes de `entites`, ne rattache aucune donnée métier et n'active pas encore l'authentification tenantée. Ne pas l'appliquer à la base actuelle avant d'avoir comparé le DDL déployé, préparé le backfill des identités et testé la migration sur une copie restaurée.

### `20261226_backfill_tenant_identity.sql`

Copie les comptes de `entites` vers `users` avec leur identifiant source conservé, puis crée leur adhésion Libreville en convertissant `SUPER_ADMIN` en `TENANT_ADMIN`. Les rôles inconnus, les courriels en conflit, les agents sans arrondissement et les doublons empêchent l'insertion au lieu d'être corrigés silencieusement. C'est un brouillon de migration de données : ne l'appliquer qu'après comparaison du DDL et répétition contrôlée des deux migrations.

### `20261226_tenantize_geography_locals.sql`

Convertit `arrondissements` puis `locaux_municipaux` en InnoDB, ajoute `tenant_id`, rattache les arrondissements à Libreville et les locaux via leur arrondissement, puis pose les contraintes composites tenant/arrondissement. Cette migration DDL n'est pas automatiquement récupérable après une exécution partielle : après tout échec, inspecter l'état exact et écrire une migration forward corrective au lieu de relancer aveuglément le fichier.

### `20261227_tenantize_allocations.sql`

Convertit `demandes_locaux` puis `baux` en InnoDB et ajoute leur portée tenantée, sans modifier les références historiques de commerçants ou de locaux. Les clés composites vers ces références ne sont volontairement pas ajoutées tant que les orphelins ne sont pas réconciliés.

## Authentification tenantée expérimentale

L'API `POST /api/v2/auth/login` vérifie un compte dans `users` et retourne un jeton court de sélection ainsi que les communes auxquelles il est membre. `POST /api/v2/auth/select-tenant` vérifie l'adhésion en base avant d'émettre les jetons tenantés. `GET /api/v2/auth/me` recharge l'adhésion active et expose le contexte vérifié ; `refresh` fait tourner le jeton stocké sous forme hachée et `logout` le révoque.

`GET /api/v2/arrondissements`, `GET /api/v2/arrondissements/:id`, `GET /api/v2/locaux`, `GET /api/v2/locaux/:id` et `GET /api/v2/demandes[/:id]` utilisent le tenant authentifié ; les agents sont limités à leur arrondissement et les commerçants à leur identité historique rattachée. Le catalogue public `GET /api/v2/public/communes/:slug/locaux[/:id]` résout le tenant par slug et ne publie que les locaux disponibles. Les routes géographiques dépendent de `20261226_tenantize_geography_locals.sql`, les demandes de `20261227_tenantize_allocations.sql`. Les routes métier v1 et les domaines non listés (création/instruction des demandes, baux, exports, fichiers et paiements) ne sont pas encore tenantés ; ne pas activer un second tenant.

## Dossiers de fichiers

### `uploads/`

Fichiers publics : logos, photos de commerçants et photos de profil.

### `private_uploads/`

Pièces jointes privées de la messagerie. Elles ne sont pas exposées comme dossier statique.

### `src/uploads/`

Ancien dossier contenant des images. Il n'est pas déclaré comme dossier statique par `server.js`.

## Contrôleurs

| Contrôleur | Responsabilité |
|---|---|
| `arrondissementController.js` | CRUD des arrondissements |
| `authController.js` | inscription, login, JWT, profil, présence |
| `bailController.js` | baux, contrats types, dates, signatures et résiliation |
| `commercantController.js` | tableau de bord, demandes, profil public et signatures |
| `localController.js` | CRUD et filtrage des locaux |
| `messagerieController.js` | messages, lecture, destinataires et pièces jointes |
| `userController.js` | utilisateurs, agents, archivage et suppression |

Vides : `attributionController.js`, `paymentController.js`, `signalementController.js`.

## Modèles

Tous les fichiers suivants sont actuellement vides :

- `Arrondissement.js`
- `Dossier.js`
- `Entite.js`
- `Local.js`
- `Payment.js`

## Services

Actif :

- `bailExpiryReminderService.js`

Vides ou non intégrés :

- `cronService.js`
- `mailService.js`
- `paymentService.js`
- `pdfService.js`

## Configuration, utilitaires et routes non utilisés

Fichiers vides :

- `src/config/env.js`
- `src/config/payment.js`
- `src/utils/geoUtils.js`
- `src/utils/validators.js`
- `src/routes/api.js`
- `src/routes/adminRoutes.js`
- `src/routes/merchantRoutes.js`
- `src/routes/publicRoutes.js`

Ces routes ne sont pas montées dans `server.js`.

## Comportements non implémentés ou incomplets

- aucun modèle ORM
- aucun gestionnaire d'erreurs global connecté
- aucun test automatisé
- aucun paiement actif
- aucun envoi d'e-mail actif
- aucune génération PDF active
- aucune route publique distincte montée
- route `GET /arrondissements/:id` potentiellement incomplète
- synchronisation de lecture `PUT /commercant/messages/:id/lu` limitée : elle retourne une réponse sans mettre à jour MySQL, la mise à jour réelle étant faite dans le contrôleur de messagerie
- nombreuses valeurs `ADMIN` résiduelles dans certaines listes de routes
