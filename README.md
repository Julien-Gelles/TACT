# T-ACT – Vote d'activités

## Structure

- **`app/`** – Frontend React (Vite, TypeScript, styled-components, React Router)
- **`back/`** – API Node.js (Express), données en base PostgreSQL

## Lancer avec Docker (recommandé)

```bash
docker-compose up --build
```

- Frontend : `http://localhost:5173`
- Backend : `http://localhost:3001`
- Base de données : PostgreSQL sur `localhost:5432` (user `tact`, password `tact`, db `tact`)

## Lancer en dev sans Docker

1. **Lancer PostgreSQL** localement (mêmes identifiants que ci-dessus) ou adapter les variables d’environnement `DB_*` côté backend.

2. **Backend** (port 3001) :
   ```bash
   npm run dev:back
   ```
   Ou depuis `back/` : `npm start`

3. **Frontend** (port 5173) :
   ```bash
   npm run dev:app
   ```
   Ou depuis `app/` : `npm run dev`

Le frontend (en dev) est configuré pour proxyfier `/api` vers `http://localhost:3001`. Ouvre `http://localhost:5173`.

## Connexion

- Mot de passe par défaut : **`tact2025`**
- Variable d’environnement : `PASSWORD` (ex. `PASSWORD=monmdp node back/server.js`)

## Création de compte (inscription)

- Le champ **token d’inscription** doit correspondre à la variable d’environnement **`PASSWORD`** (la même valeur que le mot de passe partagé de connexion).

## Données

- **Activités** : éditer `back/data/activities.json` (id, title, description, image, link, etc.).
- **Votes et disponibilités** : stockés dans PostgreSQL (tables `users`, `votes`, `availability`). La base est initialisée automatiquement au démarrage du backend.

## Build manuel (sans Docker)

- Frontend : `npm run build:app` (ou `npm run build` dans `app/`).
- Backend : pas de build, lancer avec Node.
