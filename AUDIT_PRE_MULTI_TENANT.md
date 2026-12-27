# Audit de l'existant avant le multi-tenant

**Date : 26 décembre 2026**  
**Périmètre :** dépôt `backend/` et `frontend/`, migrations présentes, documentation, tests, lint et build frontend ; schéma de la base locale configurée, consulté en lecture seule.  
**But :** identifier les blocages et incohérences à traiter avant la conception détaillée des migrations multi-tenant.

## Conclusion exécutive

Le projet a des fonctionnalités métier utiles et les 22 tests backend présents passent. Il n'est toutefois **pas prêt pour une migration multi-tenant**. L'inventaire en lecture seule de la base locale confirme 29 tables sans aucune colonne `tenant_id`, plusieurs modèles métier concurrents, seulement 10 clés étrangères, 17 tables MyISAM et des relations métier non résolues. Les principaux blocages sont l'absence d'isolation, l'absence de garanties transactionnelles sur plusieurs domaines récents et l'absence d'un mapping validé entre structures et données.

Une restructuration de l'ensemble du projet est justifiée. Elle ne doit pas commencer par déplacer les fichiers au hasard : il faut d'abord établir le schéma et les usages réels, choisir les structures canoniques, puis migrer par domaine avec sauvegardes et tests. L'état de la base déployée et le contenu de ses données n'ont pas été inspectés : le dépôt ne fournit pas de dump ni de migration initiale complète.

## Blocages avant une migration tenant

### 1. Schéma réel inventorié, migrations incomplètes

- Les migrations présentes sont principalement des ajouts à `entites`, `locaux_municipaux` et `baux`; le dépôt ne décrit pas la création initiale complète de ces tables, des rôles, des arrondissements et de leurs contraintes.
- Aucun outil d'application/suivi des migrations n'est configuré dans les scripts backend ; plusieurs instructions du README demandent une exécution manuelle.
- Le fallback vers `root` et un mot de passe vide a été supprimé de `db.js`. La configuration exige maintenant un utilisateur, une base et une variable de mot de passe explicitement définis ; en production, l'hôte et un mot de passe non vide sont obligatoires. Des tests couvrent ces refus de démarrage.
- L'inventaire en lecture seule de la base configurée `db_locaux_municipaux` a confirmé **29 tables et aucune colonne `tenant_id`**. Aucune valeur d'enregistrement métier n'a été récupérée : seuls des comptages et contrôles de relations agrégés ont été exécutés. Aucune donnée n'a été modifiée.
- L'ancienne chaîne `parc_locaux` → `dossiers_administratifs` → `factures` → `paiements` coexiste avec les tables plus récentes `locaux_municipaux`, `demandes_locaux`, `baux`, `avis_echeance` et `paiements_en_ligne`. Les messages ont également deux structures (`messages_municipaux` et `municipal_messages`, avec leurs tables associées).
- Les deux tables d'identité `entites` et `utilisateurs` existent. `entites` porte l'authentification utilisée par le backend inspecté ; `utilisateurs` contient 2 lignes dont les rôles sont vides, mais aucune requête du backend actuel ne lit ou n'écrit cette table. Une comparaison locale des emails normalisés trouve une seule identité commune, avec le même ID dans les deux tables ; l'autre ligne de `utilisateurs` n'a pas de correspondance. Ce résultat ne justifie pas à lui seul une fusion automatique.
- Le schéma contient **10 clés étrangères**, principalement dans l'ancien modèle. Plusieurs relations du modèle plus récent (`demandes_locaux`, `baux`, `avis_echeance`, `paiements_en_ligne`, messagerie et tables de documents agents) ne sont pas garanties par des clés étrangères.
- Les index uniques existants sont globaux (par exemple email, référence de bail/local ou numéro de facture) ; aucun ne porte de portée tenantée.
- La base utilise deux moteurs : **12 tables InnoDB et 17 tables MyISAM**. Le serveur local est MySQL 9.1 et son moteur par défaut est MyISAM. Des tables centrales du modèle récent (`baux`, `demandes_locaux`, `locaux_municipaux`, `avis_echeance`, `paiements_en_ligne` et plusieurs tables agent) sont MyISAM.
- Les créations des migrations d'applications, d'instruction agent et de paiement omettaient `ENGINE`. Elles déclarent désormais explicitement InnoDB dans les fichiers source, avec un test de garde ; cela ne convertit pas les 17 tables déjà présentes. La conversion et l'ajout des clés doivent rester une migration forward testée, en convertissant d'abord les tables parentes nécessaires.
- La migration de paiement déclare des clés étrangères, mais les tables réelles du module de paiement sont MyISAM et leur DDL ne contient aucune de ces contraintes. Comme elle utilise `CREATE TABLE IF NOT EXISTS`, modifier son moteur dans le fichier source ne répare pas les tables existantes. Les transactions et `SELECT ... FOR UPDATE` du code ne peuvent donc pas fournir les garanties attendues sur le schéma actuel.
- Comptages locaux confirmés : `entites` 10, `utilisateurs` 2, `arrondissements` 6, `locaux_municipaux` 7, `demandes_locaux` 6, `baux` 5, `avis_echeance` 1, `paiements_en_ligne` 1. Les anciennes tables `parc_locaux`, `dossiers_administratifs`, `factures` et `paiements` sont vides dans cette base locale ; `messages_municipaux` contient 26 lignes, contre 8 dans `municipal_messages` et 8 dans `municipal_message_recipients`.
- Les six noms d'arrondissements de la base correspondent aux six arrondissements numérotés du référentiel Libreville fourni. La colonne `code_postal` est incomplète : seul le premier arrondissement a une valeur (`10001`). Ces valeurs ne doivent pas servir de clé métier ni de code territorial sans validation.
- Les 10 lignes de `roles_geolocalises` se répartissent en 1 `SUPER_ADMIN`, 1 `AGENT_MUNICIPAL` et 8 `COMMERCANT`; `entites.type_entite` contient 8 commerçants, 1 agent et 1 valeur vide. Les 6 demandes sont `APPROUVEE`; les 5 baux se répartissent en 3 `ACTIF` et 2 `RESILIE`.
- Les contrôles agrégés trouvent des références non résolues dans les relations attendues par le code : 2 demandes pointent vers un commerçant absent de `entites` et `utilisateurs`, 1 demande vers un local absent de `locaux_municipaux` et `parc_locaux`, 1 bail vers un commerçant absent des deux tables d'identité et 3 destinataires récents absents de `entites`/`utilisateurs`.
- Les 26 lignes de `messages_municipaux` ne pointent vers aucun ID actuel de `entites` ; 10 IDs correspondent numériquement à des lignes de `utilisateurs` et 16 à aucune des deux tables. La colonne `expediteur_role` vaut `MAIRIE_LIBREVILLE` pour les 26. Cette correspondance numérique ne prouve pas qu'il s'agit des mêmes personnes. Il faut retrouver la règle historique de création avant de migrer ces messages ; aucune ligne ne doit être supprimée ou réaffectée automatiquement.

#### Première matrice source → cible (proposition, pas migration)

| Source constatée | Cible proposée | Condition avant toute transformation |
|---|---|---|
| `arrondissements` | `communes` + `arrondissements` tenantés | Les 6 noms correspondent au référentiel Libreville ; rattacher explicitement les lignes à Libreville. Ne pas utiliser `code_postal` comme clé, car il est incomplet. |
| `entites` + `roles_geolocalises` | `users` + `tenant_memberships` + `merchant_profiles` | Distinguer identité, rôle et profil ; convertir `SUPER_ADMIN` en `TENANT_ADMIN` uniquement après validation du périmètre. |
| `utilisateurs` | Source historique à réconcilier avec `users` | Une correspondance email normalisé existe ; valider le compte apparié et décider du sort du compte non apparié. Ne pas rapprocher par ID numérique seul. |
| `locaux_municipaux` | `locaux_municipaux` tenantés | Ajouter tenant et intégrité avec arrondissement après confirmation des rattachements ; convertir en InnoDB sur copie. |
| `demandes_locaux` + `baux` | Tables métier tenantées, conservées en migration | Résoudre les 3 références manquantes (2 commerçants, 1 local) avant contraintes ; vérifier que demande, bail, commerçant et local partagent le même tenant. |
| `avis_echeance` + `paiements_en_ligne` | Facturation/paiement tenantés | Garder `avis_echeance` comme source actuelle du flux ; corriger dans le futur contrat le nom `facture_id` qui pointe vers un avis ; conversion InnoDB des tables parentes/enfants et clés réelles à tester. |
| `parc_locaux`, `dossiers_administratifs`, `factures`, `paiements` | Structures historiques à vérifier puis retirer ou archiver | Vides dans cette base locale seulement ; vérifier les environnements de référence avant toute suppression. |
| `messages_municipaux` | Import historique contrôlé vers l'archive/la messagerie cible | Préserver les 26 messages ; retrouver les destinataires historiques, car 16 IDs ne correspondent à aucune identité actuelle. |
| `municipal_messages`, `municipal_message_recipients`, pièces jointes | Messagerie cible tenantée | Résoudre les 3 destinataires sans identité ; ajouter les contraintes de même tenant et convertir en InnoDB. |
| `signalements`, `agent_signalements_locaux` | Deux parcours à distinguer : signalement public et signalement opérationnel | Tables vides localement ; ne pas fusionner sans confirmer leurs contrats et règles métier. |

**Conséquence :** le schéma local est maintenant connu au niveau des tables, colonnes, moteurs et clés, mais aucun backfill fiable ne peut être écrit avant d'avoir rapproché les données des modèles concurrents, repéré les orphelins/doublons et vérifié que cette base est bien la référence métier. La conversion éventuelle des tables MyISAM doit aussi être préparée et testée sur une copie restaurable ; il ne faut pas lancer d'`ALTER TABLE` sur la base de travail ou de production pendant l'inventaire.

**Stratégie de base retenue pour la préparation :** garder la base actuelle comme base de référence et, après validation, comme base de fonctionnement multi-tenant. Il n'est pas prévu de créer une base de production par commune. Une copie restaurée temporaire est uniquement nécessaire pour répéter les migrations et vérifier la restauration ; les essais ne doivent pas modifier la base actuelle.

**Règle provisoire de conservation :** tant que les références orphelines et les destinataires historiques ne sont pas prouvés, aucune réaffectation, suppression ou fusion n'est autorisée. Les lignes restent intactes dans leurs tables sources et la migration de ces domaines s'arrête avant le backfill/les contraintes si elle ne peut pas démontrer un rattachement fiable. Une archive ou quarantaine dédiée ne sera conçue qu'après décision sur l'accès, la conservation et la durée de rétention ; ne pas inventer de correspondance à partir des seuls IDs.

Quatre migrations tenantées sont maintenant rédigées : `20261226_create_tenant_identity_foundation.sql` crée le registre `communes`, le modèle cible `users` et les adhésions `tenant_memberships`, puis provisionne Libreville ; `20261226_backfill_tenant_identity.sql` prépare une copie des comptes depuis `entites` et leur adhésion à Libreville avec conservation de l'ID source ; `20261226_tenantize_geography_locals.sql` convertit les arrondissements et locaux en InnoDB, rattache les deux niveaux à Libreville et pose leurs contraintes composites ; `20261227_tenantize_allocations.sql` ajoute la portée tenantée aux demandes et baux sans remapper leurs références historiques. Aucun de ces fichiers n'a été exécuté. Le backfill laisse échouer les cas non reconnus au lieu de choisir un rôle arbitraire ; les migrations DDL exigent une inspection et une reprise forward contrôlée en cas d'échec partiel.

L'API `/api/v2/auth` contient une première authentification tenantée : les choix de communes sont issus des adhésions en base, le jeton d'accès est vérifié contre l'adhésion courante et les jetons de renouvellement sont hachés/rotatifs. Les routes `/api/v2/arrondissements`, `/api/v2/locaux` et `/api/v2/demandes` filtrent listes et accès par ID sur le tenant vérifié ; elles appliquent la portée d'arrondissement aux agents et l'identité historique aux commerçants. Le catalogue `/api/v2/public/communes/:slug/locaux` ne publie que les locaux disponibles du tenant correspondant au slug. Ces contrôleurs ne sont pas opérationnels avant application des migrations de leur schéma ; les autres routes métier v1 ne sont pas encore tenantées.

Un premier exécuteur explicite a aussi été ajouté : il applique un fichier à la fois, utilise un verrou MySQL et inscrit son checksum dans `schema_migrations`. Il ne rejoue pas la série historique automatiquement. Une commande de prédiagnostic tenant en lecture seule rapporte aussi le nombre de tables, leurs moteurs et les tables contenant déjà `tenant_id`, sans lire de valeurs métier. Les tests sont unitaires avec une connexion simulée ; ni le prédiagnostic réel ni une migration n'ont été exécutés sur la base, car l'accès MySQL est refusé par le sandbox.

### 2. Identifiants de test codés dans le login

L'audit initial a trouvé dans `authController.js` un chemin qui réinitialisait le mot de passe du compte Super-Admin lorsqu'une combinaison de test codée dans le code était utilisée. **Ce chemin a été retiré pendant la préparation de la refonte et un test vérifie que cette combinaison est refusée si elle ne correspond pas au hash stocké.**

Le dépôt ne permet pas de savoir si ce chemin a déjà été exécuté sur la base utilisée. S'il l'a été, le hash du mot de passe de test peut être resté enregistré ; il faut donc vérifier et réinitialiser le mot de passe réel du compte via un processus de provisioning sûr avant tout déploiement. La création du compte initial doit être gérée hors du login, par un processus explicite.

### 3. Inscription et rattachement non conformes au périmètre

- `POST /auth/register` est ouvert et crée directement un commerçant ; le cahier des charges décrit des comptes commerçants créés par la mairie.
- L'inscription accepte `arrondissement_id` depuis le corps de la requête et affecte une valeur par défaut. La création du compte et de son rôle n'est pas réunie dans une transaction unique.
- L'identité, le profil commercial, le rôle et l'affectation géographique sont aujourd'hui mélangés entre `entites` et `roles_geolocalises`.

**Conséquence :** le futur tenant et l'arrondissement ne peuvent pas être déduits d'une valeur fournie librement par le client. Il faut arrêter le parcours de création cible avant de migrer les comptes.

### 4. Aucun cloisonnement par commune

Le rôle `SUPER_ADMIN` est global dans le modèle actuel. Les contrôleurs SQL n'ont pas de `tenant_id` ; certains accès s'appuient sur un filtre d'arrondissement pour les agents, mais cette protection est distribuée et ne remplace pas l'isolation par commune.

Exemples de chemins à reprendre :

- la liste des locaux peut renvoyer plusieurs arrondissements à un utilisateur non-agent ;
- le registre financier est global pour le Super-Admin et son filtre d'arrondissement vient de la requête ;
- les destinataires et envois de messagerie peuvent sélectionner les commerçants de toute la base ;
- les tâches planifiées parcourent les baux/factures globalement et l'une d'elles sélectionne un seul Super-Admin pour les rappels.

Le helper `agentScope` est défini mais n'est pas employé par les contrôleurs ; `scopeMiddleware.js` est vide. Les tests vérifient le helper et quelques règles, pas les contrôleurs réels ni les requêtes de base.

### 5. Structures historiques concurrentes et liens de données fragiles

- Le module récent utilise `avis_echeance` et `paiements_en_ligne`, tandis que le code d'archivage/suppression référence encore `factures`, `dossiers_administratifs`, `messages_municipaux` et `parc_locaux`. Toutes ces tables existent dans la base locale inspectée ; leur présence dans d'autres environnements reste à confirmer.
- `paiements_en_ligne.facture_id` référence une table `factures` par son nom, alors que le flux récent travaille avec `avis_echeance`. La contrainte est unique mais aucune clé étrangère n'en valide la cible ; il faut tracer le code et les données avant de décider si c'est une erreur de nom ou une relation métier différente.
- Les tables récentes de messagerie ne définissent pas de clés étrangères vers leurs auteurs, messages, destinataires et pièces jointes ; plusieurs sont également en MyISAM.
- Les dossiers agent ont plusieurs références parentales optionnelles sans contrainte garantissant un seul type de parent valide.
- Une échéance stocke à la fois `bail_id` et `commercant_id`, sans contrainte de base prouvant qu'il s'agit du commerçant du bail correspondant.

**Conséquence :** avant d'ajouter `tenant_id`, établir une table de correspondance des structures actuelles vers les structures canoniques, puis garantir par contraintes que les parents d'un enregistrement appartiennent au même tenant.

## Incohérences de responsabilités et de rôles

- Le backend utilise `SUPER_ADMIN`, tandis que la cible retenue est `TENANT_ADMIN`. Le passage n'est pas encore implémenté.
- Le frontend reconnaît aussi `ADMIN` et certains composants se basent sur l'email `superadmin@mairie.ga`; la matrice backend ne reconnaît pas `ADMIN`. L'interface peut donc afficher des actions que l'API refuse, et l'identité d'administration est codée côté client.
- `entites.type_entite`, `roles_geolocalises.role` et les colonnes `arrondissement_id` portent des informations qui se recoupent. L'authentification choisit parfois un rôle depuis `roles_geolocalises`, parfois depuis le type d'entité, avec un fallback commerçant.
- L'affectation d'arrondissement est répétée dans l'entité et le rôle géolocalisé. Les changements doivent maintenir les deux copies et invalider les sessions.
- `roleMiddleware.js` ne fait que réexporter des fonctions d'un autre middleware ; `checkRoleAndGeo` et `authorize` sont deux chemins de contrôle parallèles.
- Le README décrit des routes backend autorisant encore `ADMIN`, alors que la matrice active n'inclut pas ce rôle. Il affirme aussi que `getArrondissementById` n'est pas exporté, alors que le contrôleur l'exporte bien.

## Structure backend et qualité de code

- Les contrôleurs contiennent directement SQL, règles métier, validation HTTP, transactions, gestion de fichiers et parfois génération de notifications. Mesures relevées : `agentController.js` ~1 409 lignes, `userController.js` ~845, `commercantController.js` ~585, `bailController.js` ~503.
- 17 fichiers backend présents sont vides, notamment `errorHandler.js`, `scopeMiddleware.js`, plusieurs modèles, contrôleurs, routes, `cronService.js`, `geoUtils.js` et `validators.js`. Les couches annoncées par leur nom ne correspondent donc pas à des responsabilités réellement implémentées.
- Les routes réellement montées sont déclarées directement dans `server.js`. Plusieurs fichiers de routes vides (`publicRoutes.js`, `merchantRoutes.js`, `adminRoutes.js`, `api.js`) ne constituent pas des API actives.
- Les fichiers de modèles sont vides alors que les contrôleurs interrogent MySQL directement.
- Le gestionnaire d'erreurs commun est vide et n'est pas enregistré comme middleware final.

**Conséquence :** la cible doit regrouper le code par domaines métier, avec des fichiers créés seulement lorsqu'ils portent une vraie responsabilité. L'inventaire d'importations et d'usages doit précéder la suppression des fichiers vides ou historiques.

## Fonctionnel manquant ou éloigné du cahier des charges

- Le Portail Citoyen n'est pas implémenté comme API publique : les routes publiques sont vides/non montées et la lecture des locaux exige un token. La page principale ne propose que connexion/inscription et dashboards.
- Le formulaire d'inscription public est en contradiction avec la création de comptes commerçants par la mairie décrite au cahier des charges.
- Les coordonnées d'arrondissement et polygones de carte sont statiques dans `MapManagement.jsx`; il n'existe pas de référentiel officiel de quartiers ni de géométries tenantées dans les migrations.
- Les coordonnées de locaux sont gérées comme latitude/longitude séparées, sans schéma spatial ni index spatial démontré dans le dépôt.
- Stripe et la devise XAF sont codés comme configuration globale ; leur paramétrage par commune et la validation du prestataire selon le contexte gabonais restent à décider.

## Frontend : structure, UX et stabilité

- Les principaux écrans sont très volumineux : `CommercantDashboard.jsx` ~1 362 lignes, `BauxManagement.jsx` ~1 066, `UsersManagement.jsx` ~744, `MapManagement.jsx` ~728.
- Les URL API pointent vers `localhost:5000` dans de nombreux composants et `App.jsx`; CORS est fixé à `localhost:5173`. Ce n'est pas une configuration de déploiement multi-environnement.
- `react-router-dom` est déclaré mais aucun routeur n'est utilisé ; `App.jsx` commute les espaces selon l'état local, le rôle et parfois l'email.
- `index.css` est importé à la fois par `main.jsx` et `App.jsx`; `App.css` existe mais n'est pas importé.
- Le CSS global définit du vert et suit automatiquement le thème système, l'authentification utilise du bleu nuit/ambre et les dashboards utilisent des classes Tailwind sombres. Les tokens ne forment pas un système visuel cohérent.
- De nombreuses actions utilisent `alert`, `confirm` et `prompt` natifs au lieu de retours d'état et dialogues cohérents.
- **Lint frontend en échec : 11 erreurs**, notamment imports/variables inutilisés et une règle React de mise à jour d'état dans un effet. Voir `npm run lint`.
- Le build frontend réussit, mais le bundle JavaScript principal est d'environ 650 kB minifié et dépasse le seuil de 500 kB annoncé par Vite.
- Aucun script ni test frontend automatisé n'est déclaré.

## Couverture de validation actuelle

- `npm test` dans `backend/` : **22 tests réussis**, dont un test de régression du login sans accès à la base, des tests de configuration de base fail-closed et un garde-fou InnoDB pour les créations de tables. Les autres couvrent surtout des helpers de transition, suitability, paiement et une partie de la matrice d'accès.
- Le démarrage réel de l'API a répondu sur `GET /api/v1` après contrôle `SELECT 1`. Un essai avec une base inexistante s'est terminé avec le code `1` avant l'ouverture du serveur ; les planificateurs ne démarrent qu'après un contrôle réussi.
- Aucun test d'intégration de contrôleur/base de données et aucun test d'isolation entre tenants.
- `npm run lint` dans `frontend/` : échec sur 11 erreurs.
- `npm run build` dans `frontend/` : réussite avec avertissement de taille de bundle.
- Pas de lint backend dans les scripts npm. La base locale configurée a été inspectée en lecture seule ; aucun dump restaurable ni environnement de production n'a été vérifié.

## Points positifs à préserver

- La matrice `ACCESS_MATRIX` existe déjà et les permissions d'agent sont mieux centralisées que dans les premiers contrôleurs.
- Les requêtes de certains flux agent limitent effectivement les données par arrondissement issu du compte authentifié.
- Les transactions sont utilisées dans plusieurs opérations sensibles de baux, demandes et paiements.
- La confirmation Stripe passe par un webhook dont la signature est vérifiée ; le paiement n'est pas confirmé uniquement par le retour navigateur.
- Les pièces de messagerie et quittances disposent de chemins de téléchargement protégés distincts des uploads publics.
- Les règles de transition des baux/locaux et les compatibilités d'activités ont des tests unitaires.

## Ordre recommandé avant d'activer le multi-tenant

1. **Référence de données** : obtenir le DDL réel, inventorier tables/colonnes/contraintes et produire des comptes de lignes/orphelins sur une copie locale protégée.
2. **Décisions métier** : valider les comptes commerçants (création municipale ou inscription), l'identité multi-commune, les rôles retenus, les structures de facturation canoniques, la configuration de paiement et le référentiel géographique.
3. **Nettoyage critique** : le chemin de mot de passe de test est supprimé ; vérifier/renouveler le mot de passe éventuellement persisté, valider la configuration au démarrage, remplacer les URL fixes et clarifier les incohérences de rôles.
4. **Réconcilier les modèles** : établir la correspondance entre identités, locaux, baux, facturation, paiements et messagerie ; confirmer les relations par agrégats et contrôles d'orphelins sur une copie restaurable.
5. **Schéma cible et migrations** : modéliser tenant, adhésions et périmètres ; définir InnoDB et les contraintes tenantées ; mettre en place un historique de migrations puis rejouer conversion/backfill/restauration sur une copie.
6. **Test d'isolation minimal** : deux tenants de test, mêmes types d'utilisateurs/ressources, puis vérification des listes, IDs directs, recherches, fichiers, exports, messagerie, paiements et jobs.
7. **Refonte par domaines** : migrer API et UI par parcours, garder temporairement les contrats nécessaires, supprimer chaque ancienne structure dès que sa migration est vérifiée.
8. **Feu vert second tenant** : seulement après tests d'isolation de bout en bout, inventaire des tâches planifiées et contrôle des exports/fichiers.

## Limites de cet audit

Cet audit couvre le contenu versionné, les commandes exécutées, les métadonnées et des agrégats de la base locale configurée. Aucune valeur de donnée personnelle n'a été consultée ou incluse dans le rapport. Il ne couvre pas les déploiements, les secrets en environnement ni les comportements observés en production. Les volumes et liens mesurés peuvent différer en production ; les références non résolues exigent un rapprochement historique sur une copie restaurable avant toute migration.
