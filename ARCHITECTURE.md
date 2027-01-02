# Architecture multi-tenant

Une seule application et une seule base servent plusieurs communes (tenants).

## Comptes
- `users` : identité et mot de passe, partagés entre communes.
- `tenant_memberships` : rôle, arrondissement, statut et empreinte du refresh token, par commune.
- Rôles : `TENANT_ADMIN` (exposé à l'API sous `SUPER_ADMIN`), `AGENT_MUNICIPAL`, `COMMERCANT`.
- `entites` et `roles_geolocalises` sont des archives : l'application ne les lit et ne les écrit plus.

## Isolation
- Chaque table métier porte `tenant_id`, sans valeur par défaut.
- La commune vient du jeton vérifié, jamais d'un identifiant envoyé par le client.
- Toute nouvelle requête doit filtrer par `tenant_id`, ou agir sur une ligne déjà vérifiée.

## API
- `/api/v1` : application.
- `/api/v2/public` : consultation publique par commune.

## Nouvelle commune
`ADMIN_PASSWORD=... node scripts/create-commune.js <slug> "<Nom>" <email>`

## Limites connues
- Les zones de la carte et la page d'inscription publique ne couvrent que Libreville.
- Les fichiers ne sont pas rangés par dossier de commune ; l'accès aux fichiers privés est vérifié en base,
  les images publiques restent accessibles par leur adresse.
- La sécurisation (upload, inscription ouverte, limite de connexion, cookies) reste à faire.
