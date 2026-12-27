# Architecture cible — Plateforme des locaux municipaux

## 1. Objectif et décisions structurantes

Cette architecture fait évoluer l'application actuelle vers une plateforme utilisable par plusieurs communes, en commençant par Libreville.

Décisions retenues :

- **Monolithe modulaire** : une API et un déploiement backend, organisés par domaines métier. Pas de microservices à ce stade.
- **Base MySQL partagée, schéma partagé** : chaque donnée métier est rattachée à une commune et chaque accès est filtré côté serveur.
- **La commune est le tenant**. Un arrondissement est un périmètre interne à la commune ; un quartier est une subdivision géographique. Une mairie centrale ou d'arrondissement est une structure administrative, pas un tenant.
- **Le contexte d'accès est établi par le backend** à partir d'une adhésion vérifiée, jamais à partir d'un `tenant_id` librement fourni par le client.
- **Refonte incrémentale** : d'abord sécuriser le modèle de données et les frontières d'accès, puis déplacer les fonctionnalités vers les modules cibles. Ne pas réécrire tous les flux en une seule opération.

### Périmètre de la restructuration

La cible couvre **l'ensemble du projet**, pas seulement l'ajout d'un champ tenant ni le rangement du backend :

- refonte du modèle relationnel, des migrations et du rattachement des données existantes ;
- réorganisation des responsabilités backend, règles d'accès, API, traitements planifiés et fichiers ;
- réorganisation du frontend, des parcours par rôle, des composants, formulaires, styles et événements ;
- harmonisation de la configuration, des tests et de la documentation avec les nouvelles frontières métier.

Le résultat final peut donc remplacer largement la structure actuelle et supprimer les anciennes structures qui ne sont plus canoniques. L'exécution est découpée en étapes pour contrôler les régressions et protéger les données ; ce découpage ne réduit pas le périmètre final. Les compatibilités temporaires ne sont conservées que pendant une migration vérifiée, pas comme deuxième architecture permanente.

## 2. Périmètre fonctionnel

Les domaines métier sont :

1. **Identité et accès** : comptes, sessions, adhésions à une commune, rôles et périmètres.
2. **Communes et territoires** : communes, arrondissements, quartiers et référentiels cartographiques.
3. **Catalogue public** : carte, locaux publiés, filtres et signalements citoyens.
4. **Locaux** : fiches, coordonnées, disponibilité et maintenance.
5. **Demandes d'attribution** : candidatures, instruction, pièces et décisions.
6. **Baux** : contrats, signatures, historique et échéances.
7. **Opérations terrain** : inspections, anomalies, documents et propositions d'agents.
8. **Communication** : messages, destinataires, notifications et pièces jointes.
9. **Finances** : avis d'échéance, paiement, quittances, relances et exports.
10. **Administration et audit** : gestion des membres, tableaux de bord, historique des actions.

Le portail public, l'espace commerçant et l'administration sont des interfaces différentes sur les mêmes domaines et services, avec des autorisations distinctes.

## 3. Modèle d'identité, de commune et d'autorisation

### Géographie de Libreville

Le référentiel initial est une commune `Libreville` avec six arrondissements. La mairie centrale administre l'ensemble de cette commune ; chaque mairie d'arrondissement correspond à une responsabilité de proximité. Les quartiers sont rattachés au référentiel territorial, sans supposer qu'une limite de quartier correspond nécessairement à une seule zone administrative.

Akanda, Owendo et Ntoum sont des communes séparées à garder comme tenants futurs. Elles ne doivent pas être créées comme arrondissements de Libreville.

Les noms et frontières de quartiers doivent être validés avant d'être utilisés comme référentiel officiel. Le fichier fourni donne des quartiers principaux et signale des rattachements partiels, mais ne fournit pas de géométrie de limites.

### Entités conceptuelles

| Entité | Responsabilité |
|---|---|
| `communes` | Tenant : identité, slug, statut, pays, fuseau horaire, devise et paramètres de la commune |
| `arrondissements` | Périmètres administratifs d'une commune |
| `quartiers` | Référentiel géographique rattaché à un ou plusieurs périmètres validés |
| `users` | Identité de connexion et attributs communs au compte |
| `tenant_memberships` | Appartenance d'un utilisateur à une commune, rôle, statut et arrondissement éventuel |
| `merchant_profiles` | Profil commercial propre à une commune |

Le modèle d'adhésions permet à un même compte de travailler dans plusieurs communes sans partager implicitement ses droits. Si le besoin multi-commune pour un même compte est définitivement exclu, le modèle pourra être simplifié, sans supprimer le tenant des données métier.

### Refonte de la base de données

La base actuelle reste la base de référence et la base de fonctionnement cible : le multi-tenant ne demande pas une base de production par commune. La stratégie est une **migration contrôlée de l'existant**, pas une suppression/recréation des données. Une copie temporaire de cette base sert uniquement à répéter et valider sauvegarde, conversion et migration avant d'appliquer les changements à la base actuelle. Le dépôt ne contient pas le DDL initial complet et l'environnement de production n'a pas été vérifié ; tout DDL tenanté rédigé à partir de l'inventaire local reste un brouillon jusqu'à comparaison avec le schéma réellement déployé.

Modèle logique initial :

```text
communes (tenant)
├── arrondissements
│   └── quartiers (avec relation multiple si nécessaire)
├── locaux_municipaux
├── tenant_memberships ── users
│   └── merchant_profiles
├── demandes_locaux ── locaux_municipaux, merchant_profiles
├── baux ── demandes_locaux, locaux_municipaux, merchant_profiles
├── avis_echeance ── baux
│   └── paiements_en_ligne
└── messagerie, dossiers agents, notifications et audit
```

La portée tenant des tables métier est la suivante :

| Données | Propriétaire tenant | Règle cible |
|---|---|---|
| Arrondissements et quartiers | `communes` | Identité et code uniques dans la commune ; quartier multi-rattachement si les frontières l'exigent |
| Locaux | Commune et arrondissement | Le tenant du local et celui de son arrondissement doivent être identiques |
| Membres et rôles | `tenant_memberships` | Une adhésion détermine rôle, état et périmètre d'arrondissement ; le compte d'identité est distinct |
| Profil commerçant | Commune et utilisateur | Profil et informations commerciales propres à la commune |
| Demandes, baux et opérations agents | Commune et ressources parentes | Le demandeur, le local, le bail et l'agent doivent appartenir au même tenant autorisé |
| Avis et paiements | Commune, bail et commerçant | Une facture, son bail, son commerçant et son paiement doivent appartenir au même tenant |
| Messages, destinataires et fichiers | Commune et dossier/message | Les destinataires et fichiers restent dans le tenant du message ou dossier |
| Notifications, propositions et audits | Commune et ressource concernée | L'acteur, la ressource et le journal ne peuvent pas traverser les tenants |
| Configuration municipale | Commune | Paramètres de paiement, courriel, marque, modèles et publication configurés séparément |

À l'exception de l'identité de connexion globale (`users`) et des référentiels techniques réellement partagés, les agrégats appartenant à une commune doivent porter `tenant_id`. Les tables enfants conservent cette portée, directement ou via des relations composites vérifiables ; elle ne doit pas reposer uniquement sur une jointure supposée correcte dans chaque contrôleur.

Contraintes et index à concevoir avec le schéma réel :

- clés uniques tenantées, par exemple `(tenant_id, code)` pour un arrondissement ;
- clés uniques composées `(tenant_id, id)` sur les parents référencés par des données tenantées ;
- clés étrangères composites qui incluent `tenant_id`, pour interdire les liens inter-communes ;
- index commençant par `tenant_id` sur les requêtes de liste et de recherche fréquentes ;
- unicité globale normalisée de l'identifiant de connexion si un compte unique peut rejoindre plusieurs communes ; unicité tenantée des profils métier si approprié.

Ce modèle conduit notamment à séparer progressivement l'actuelle table `entites` : l'identité et les identifiants d'authentification vont dans `users`, les rôles et affectations dans `tenant_memberships`, et les informations propres au commerçant dans `merchant_profiles`. Les tables actuelles de locaux, demandes, baux, paiements, messagerie et opérations agents sont conservées et migrées en place lorsque c'est possible ; leur rattachement au tenant est ajouté et validé avant de rendre la colonne obligatoire.

### Matrice des rôles cible

| Capacité | `TENANT_ADMIN` | `AGENT_MUNICIPAL` | `COMMERCANT` |
|---|---|---|---|
| Périmètre | Une commune, tous ses arrondissements | Une commune et son arrondissement d'affectation | Ses propres données dans la commune |
| Créer/configurer des communes | Non ; provisionnement opérationnel contrôlé hors de l'espace métier | Non | Non |
| Administrer utilisateurs et agents | Oui, dans sa commune | Non | Non |
| Gérer territoires et locaux | Gestion complète de sa commune | Lecture, inspection et propositions dans son arrondissement ; pas d'édition finale | Consultation du catalogue publié |
| Demandes de locaux | Instruction et décision finale dans sa commune | Instruction, avis et compléments ; pas de décision finale | Dépôt et suivi de ses demandes, réponse aux compléments |
| Baux | Création, gestion, signature administrative et résiliation | Création à partir d'une demande approuvée, gestion limitée des brouillons/dates non signés ; pas de signature ni résiliation finale | Consultation de ses baux et signature lorsque le workflow l'autorise |
| Paiements | Émission des avis, suivi et exports financiers de sa commune | Pas d'accès au registre financier | Consultation et paiement de ses avis, téléchargement de ses quittances |
| Messages et documents | Messages municipaux de sa commune | Notifications et avis autorisés pour son périmètre ; pièces liées aux dossiers autorisés | Lecture de sa boîte de réception et de ses documents autorisés |
| Rapports et audit | Vue complète de sa commune | Rapports et audit limités à son arrondissement et à ses actions autorisées | Ses propres informations et historiques |

Le premier périmètre n'inclut pas de rôle `PLATFORM_ADMIN` : l'ajout d'une commune se fait par un processus opérationnel contrôlé, pas via un compte global ayant des pouvoirs métier. Un rôle d'opérateur de plateforme ne sera à concevoir que si une exploitation SaaS centrale le justifie ; il devra alors être séparé des rôles municipaux et audité.

L'**Espace Public (Portail Citoyen)** est un parcours applicatif, pas un rôle de cette matrice. La consultation des données publiées et le dépôt d'un signalement public ne nécessitent pas, par défaut, de compte ni d'adhésion à une commune. Si le suivi des signalements impose ultérieurement un compte citoyen, son authentification devra être conçue séparément des adhésions et rôles municipaux.

Les permissions métier doivent être centralisées et séparées de la portée territoriale. La portée effective est l'intersection de la permission, du tenant actif et, pour un agent, de son arrondissement.

## 4. Règles d'isolation des données

### Contexte d'une requête

1. Une route publique résout une commune active via un slug ou un domaine public.
2. Une route authentifiée valide le token, recharge l'utilisateur et l'adhésion active depuis la base.
3. Le backend place dans le contexte de requête le `tenant_id`, le rôle et le périmètre d'arrondissement autorisés.
4. Les services et dépôts utilisent ce contexte pour lire et écrire les données.
5. Un changement de commune nécessite une adhésion valide et une nouvelle sélection de contexte. Le client ne peut pas fabriquer une adhésion en envoyant un identifiant.

Le token peut contenir un identifiant d'adhésion et un contexte signé, mais la base demeure la source d'autorité pour les adhésions révoquées, les rôles changés et les affectations d'agents.

### Données tenantées

Les agrégats métier sont rattachés directement à une commune ou à un parent tenanté avec une intégrité explicite :

- territoires et locaux ;
- profils commerçants, demandes et dossiers d'instruction ;
- baux, échéances, paiements et quittances ;
- messages, pièces jointes, notifications et audits ;
- configuration de paiement, de courriel, de marque et de publication.

Quand un enfant référence un parent, la base et le service doivent empêcher les combinaisons entre tenants. Des clés étrangères composites sur `(tenant_id, id)` sont à privilégier pour les associations critiques, en complément des filtres SQL.

Les identifiants transmis dans les paramètres d'URL servent à désigner une ressource, pas à prouver le droit d'accès à cette ressource. Cela s'applique aussi aux exports, téléchargements, traitements planifiés et webhooks.

### Données globales et configuration

Les référentiels de catégories réellement partagés peuvent être globaux. Les noms, règles de location, modèles, paramètres, coordonnées de paiement et données administratives qui varient par commune doivent être tenantés. Une configuration globale ne doit jamais devenir un moyen de contourner l'isolation métier.

## 5. Architecture backend

Conserver Express, MySQL et JavaScript/CommonJS à court terme. La refonte est radicale sur les frontières métier, la responsabilité des fichiers et le schéma de données, mais progressive dans son exécution pour préserver les comportements validés. Ne pas ajouter une couche, un dossier ou une abstraction sans responsabilité réelle.

### Structure cible compacte

```text
backend/
├── migrations/
├── scripts/
├── src/
│   ├── app.js                 # composition Express et montage des routes
│   ├── server.js              # démarrage du serveur et des jobs
│   ├── config.js              # configuration validée au démarrage
│   ├── core/                  # DB, identité, tenant, permissions, erreurs
│   ├── infrastructure/        # adaptateurs courriel, fichiers, paiement
│   ├── jobs/                  # traitements planifiés
│   └── modules/
│       ├── identity/          # comptes, adhésions et rôles
│       ├── territory/         # communes, arrondissements, quartiers
│       ├── premises/          # locaux et catalogue public
│       ├── allocation/        # demandes et baux
│       ├── operations/        # dossiers agents, terrain et audit
│       ├── communication/     # messagerie et pièces jointes
│       └── finance/           # échéances, paiements et quittances
└── test/
```

Les modules sont les frontières métier, pas une invitation à multiplier les fichiers. Chaque module regroupe uniquement ce dont il a besoin : une entrée HTTP (routes et handlers), les services lorsque des règles métier/orchestrations le justifient, et un dépôt SQL lorsque l'accès aux données mérite d'être isolé. Une petite fonctionnalité peut garder routes et handler ensemble ; une fonctionnalité complexe peut les séparer. Ne pas créer un fichier par table, un `index.js` de réexportation systématique, ni un service/repository qui ne fait que transmettre un appel.

Responsabilités non négociables :

- `app.js` compose HTTP et monte les routes ; il ne contient pas les règles métier. `server.js` démarre l'écoute et les jobs.
- `core/` porte les capacités transversales réellement partagées : pool/transactions DB, identité, contexte tenant, autorisation et erreurs HTTP.
- Les requêtes SQL d'un domaine appartiennent au module concerné ; chaque lecture/écriture reçoit le contexte d'accès et applique le tenant côté serveur.
- `infrastructure/` contient les adaptateurs techniques ; `jobs/` contient les traitements périodiques et appelle les services métier tenant-aware.
- Les erreurs suivent un format commun, sont visibles par le client quand approprié et journalisées sans exposer de données sensibles.
- Les migrations sont versionnées, suivies et testées sur une copie restaurable ; chaque table transactionnelle déclare explicitement `ENGINE=InnoDB` sans dépendre du moteur par défaut du serveur. Le schéma SQL est la source de vérité, pas des modèles applicatifs vides ou non utilisés.

### Nettoyage de l'existant

La refonte comprend un inventaire des routes montées, imports, contrôleurs, requêtes SQL, fichiers, tables et colonnes réellement utilisés. Les fichiers vides, routes non montées, doublons de logique, anciennes branches de rôles et structures de données contradictoires sont supprimés **uniquement après** avoir vérifié leurs références, leurs usages en production et le devenir de leurs données.

En particulier, les anciennes structures de facturation (`factures`/`paiements`) coexistent dans la documentation avec le module récent (`avis_echeance`/`paiements_en_ligne`). Il faut décider, à partir du schéma et des données réels, quelle structure est canonique et migrer ou archiver l'autre ; conserver deux sources de vérité n'est pas la cible. Même règle pour les rôles historiques et les modules vides/non montés.

Le nettoyage se fait par domaine avec une seule source de vérité à la fin de chaque étape. Pas de suppression massive, de renommage général ou de double système permanent. Chaque déplacement ou retrait doit être accompagné de tests qui prouvent que les routes et règles métier attendues sont préservées.

## 6. Architecture frontend

Garder React/Vite et organiser l'interface par parcours, avec des composants communs et un client API unique :

```text
frontend/src/
├── app/
│   ├── App.jsx
│   ├── router.jsx
│   └── providers/
├── features/
│   ├── public-map/
│   ├── auth/
│   ├── tenant-context/
│   ├── merchant/
│   ├── administration/
│   ├── agent-workspace/
│   ├── locals/
│   ├── leases/
│   ├── messaging/
│   └── payments/
├── components/
│   ├── ui/
│   ├── maps/
│   └── layout/
├── services/
│   └── apiClient.js
├── hooks/
├── utils/
└── styles/
```

### Direction visuelle et styles

La palette principale demandée est **bleu nuit, orange et blanc** :

- bleu nuit pour la structure, la navigation et les éléments de marque ;
- blanc et neutres clairs pour les surfaces de lecture, formulaires et tableaux ;
- orange pour les actions principales, éléments actifs et accents, sans l'utiliser comme fond dominant ;
- couleurs sémantiques séparées pour succès, avertissement et erreur.

Les couleurs, espacements, typographies, rayons, ombres et transitions sont des tokens centralisés (variables CSS et thème Tailwind). Les composants ne réinventent pas leurs propres couleurs. Le contraste, les états de focus et la lisibilité doivent rester accessibles ; une information ne doit jamais être indiquée par la couleur seule.

Établir un petit ensemble de composants réutilisables avant de redessiner tous les écrans : boutons, champs, listes déroulantes, cartes, tableaux, états vides/chargement/erreur, notifications et dialogues. Tailwind reste utile pour la composition des vues ; le CSS spécifique est isolé par fonctionnalité ou composant. Éviter les styles globaux propres à une page et le mélange de plusieurs implémentations concurrentes d'un même composant.

### Formulaires et comportements

- Formulaires groupés selon le parcours de l'utilisateur, avec libellés visibles, champs obligatoires explicites, aide au format et validation compréhensible près du champ.
- États cohérents : repos, chargement, envoi, succès, erreur et formulaire vide. Pendant une mutation, empêcher les doubles soumissions, indiquer l'action en cours et préserver les valeurs en cas d'erreur.
- Les confirmations sont réservées aux actions irréversibles ou importantes. Les erreurs de validation restent dans le formulaire ; les retours de succès utilisent une notification discrète.
- Remplacer progressivement `window.alert`, `window.confirm` et `window.prompt` par des composants cohérents. Un dialogue de confirmation doit avoir un titre et des actions claires, gérer le focus et le clavier (dont Échap), rester utilisable sur mobile et annoncer son rôle aux technologies d'assistance.
- Conserver filtres, sélection et position de travail après une action lorsque c'est pertinent. Afficher un retour immédiat sans cacher un échec réseau ou métier.

### Placement et fluidité

Chaque espace (public, commerçant, administration/agent) doit avoir une navigation et une hiérarchie visuelle adaptées, mais partager les mêmes règles de composants et d'espacement. Les actions principales doivent être faciles à repérer ; les formulaires et tableaux évitent la densité inutile. Les mises en page doivent fonctionner sur mobile, tablette et desktop sans masquer les actions essentielles.

La fluidité vient d'abord de comportements prévisibles : navigation sans rechargements inutiles, chargement visible, messages d'erreur explicites, boutons désactivés uniquement quand nécessaire, animations courtes et réduites si l'utilisateur préfère moins de mouvement. Les modales ne doivent pas remplacer la navigation ou servir à entasser des formulaires longs.

### Écarts frontend connus à résorber

Dans l'existant, le CSS global utilise encore le vert et adapte automatiquement le thème au mode système, alors que l'authentification utilise déjà du bleu nuit et de l'orange. Plusieurs écrans ajoutent leurs styles directement avec des classes Tailwind, et des actions reposent sur des dialogues natifs du navigateur. Cette hétérogénéité confirme qu'il faut d'abord établir les tokens et composants communs, puis migrer les parcours écran par écran plutôt que faire une réécriture visuelle d'un seul bloc.

Le contexte de commune sert à afficher le bon nom, la carte et les préférences ; il ne remplace jamais le contrôle backend. Les URLs API, le choix de tenant et la configuration d'environnement doivent être centralisés. Les limites d'arrondissements et quartiers viennent des données du backend, et non de polygones codés en dur dans les composants.

La refonte UI se valide par parcours réels et aux tailles d'écran principales, avec vérification clavier/focus et des états chargement, erreur, succès et confirmation. Les tests de composants ou parcours automatisés sont ajoutés au fur et à mesure des écrans refondus.

## 7. Paiements, fichiers et traitements planifiés

- Garder le paiement externalisé : aucune donnée de carte n'est stockée par l'application.
- Isoler les paramètres de prestataire par commune et stocker les secrets dans une configuration de secrets, pas en clair dans les tables métier.
- Vérifier la facture, son tenant, son montant et sa devise lors de la création de session et au webhook ; rendre le traitement idempotent.
- Ranger les fichiers par tenant dans une abstraction de stockage. Les pièces privées ne sont accessibles qu'après vérification du tenant et du droit sur le dossier.
- Faire passer les relances, échéances et exports par le contexte du tenant ; une tâche globale parcourt explicitement les tenants actifs, sans réutiliser un administrateur arbitraire.
- Garder Stripe/XAF comme configuration actuelle à confirmer pour le Gabon ; le choix du prestataire et les paramètres de règlement sont une décision métier par commune.

## 8. Contrats API indicatifs

- `GET /api/v2/public/communes/:slug/locaux` : catalogue publié d'une commune.
- `POST /api/v2/auth/login` et `POST /api/v2/auth/select-tenant` : authentification puis sélection vérifiée d'une adhésion.
- `GET /api/v2/auth/me` : utilisateur et contexte actif issus de l'adhésion vérifiée.
- `GET /api/v1/territoires/arrondissements` et `/quartiers` : référentiels du tenant actif.
- `/api/v1/locaux`, `/demandes`, `/baux`, `/paiements`, `/messages` : ressources de la commune active, avec autorisations adaptées au rôle.
- `POST /api/v1/public/communes/:slug/signalements` : dépôt public limité aux informations et pièces autorisées.

Les routes privées n'acceptent pas un `tenant_id` comme filtre d'autorisation. Un filtre d'affichage facultatif doit rester à l'intérieur du tenant courant.

L'API v2 d'identité et de sélection vérifie les adhésions dans les tables tenantées. Les parcours v2 de lecture des arrondissements et locaux filtrent par tenant et par arrondissement authentifié pour les agents. Ils ne remplacent pas l'isolation des autres requêtes métier : les routes v1 actuelles restent historiques jusqu'à migration et filtrage domaine par domaine.

## 9. Plan de transition

1. **Établir la référence** : conserver la base actuelle comme source de vérité, récupérer son DDL réel, inventorier tables, contraintes, volumes et relations ; créer puis vérifier une copie temporaire restaurée avant toute transformation. Ne pas copier de données sensibles dans les documents ou outils externes. La copie de test n'est pas une nouvelle base de production ni une base par commune.
2. **Préparer le schéma cible et le backfill** : écrire les migrations versionnées sur une copie de la base ; créer la commune Libreville ; ajouter d'abord les nouvelles colonnes de manière compatible.
3. **Rattacher l'existant** : remplir `tenant_id` pour chaque enregistrement, en utilisant les relations métier et une règle explicite. Ne pas déduire silencieusement des rattachements ambigus ; produire un rapport des lignes non résolues.
4. **Vérifier avant contrainte** : comparer les volumes, vérifier qu'aucun tenant n'est nul, qu'aucune relation ne traverse de tenant et que les données représentatives sont intactes ; tester restauration et retour arrière.
5. **Verrouiller le schéma** : ajouter `NOT NULL`, index et clés composites après validation du backfill ; déployer le code compatible avec l'ancien et le nouveau schéma selon une bascule maîtrisée.
6. **Fermer les accès** : contexte d'adhésion, contrôle central, filtrage SQL et intégrité des relations pour tous les modules. Tester en priorité les accès directs par ID.
7. **Extraire les domaines progressivement** : commencer par territoires/locaux, puis demandes/baux, utilisateurs, messagerie et paiements. Maintenir les API existantes pendant les transitions nécessaires au frontend.
8. **Rendre l'interface pilotée par les données** : catalogue public, contexte de commune, cartes et paramètres chargés par tenant.
9. **Valider puis ouvrir d'autres communes** : rejouer le backfill sur une copie, vérifier les exports et tâches de fond, puis seulement activer de nouveaux tenants.

### Règles d'exécution des migrations

- Ne pas exécuter toutes les migrations historiques comme si elles représentaient l'état complet de la base : le dépôt ne contient pas le DDL initial et certaines migrations ont déjà pu être lancées manuellement. Établir un état de référence à partir de la copie restaurée et inventorier, migration par migration, ce qui est déjà présent avant d'adopter un registre de versions.
- Les migrations de schéma sont forward-only et découpées en changements vérifiables. MySQL peut valider implicitement des opérations DDL ; ne pas compter sur une transaction SQL pour annuler une conversion de moteur ou un `ALTER TABLE`. La restauration de la copie est le mécanisme de retour arrière pendant les essais.
- Convertir les tables MyISAM une à une, après vérification de leurs références et dans l'ordre parent → enfant requis par les clés étrangères. Après chaque conversion, contrôler le moteur, les volumes et les contraintes effectivement créées.
- Utiliser une séquence expand/backfill/contract : créer le tenant Libreville et ajouter les rattachements d'abord nullables ; remplir depuis une table de correspondance explicite ; comparer les volumes et bloquer sur toute ligne non résolue ; rendre les rattachements obligatoires et ajouter les clés composites seulement après validation.
- Conserver pour chaque rattachement la table et la clé source, le tenant cible, la règle de correspondance et sa preuve. Les égalités d'identifiants entre tables différentes ne prouvent pas qu'il s'agit de la même personne ou ressource.
- Ne jamais considérer `CREATE TABLE IF NOT EXISTS` comme une réparation d'une table déjà présente : cette clause ne convertit pas son moteur et ne garantit pas que son DDL correspond au fichier de migration.

Conditions minimales avant l'activation d'un second tenant :

- aucun accès par liste, identifiant, export ou fichier ne peut traverser une commune ;
- tous les enfants référencent des parents du même tenant ;
- l'agent reste limité à son arrondissement dans son tenant ;
- les traitements automatiques et notifications sont adressés à la bonne commune ;
- les tests d'isolation couvrent les parcours admin, agent, commerçant et public.

## 10. État actuel et écarts connus

Cette architecture décrit la **cible**, pas l'état déjà implémenté. Aujourd'hui, les contrôleurs contiennent des requêtes SQL directes, l'accès admin est global, la portée par arrondissement est assemblée dans plusieurs endroits et les coordonnées cartographiques sont codées côté frontend. Le dépôt n'inclut pas de schéma initial complet ; le schéma de la base utilisée doit être vérifié avant toute migration de données.
