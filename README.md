# Daylight Todo

A small Astro todo app with a persistent JSON document store for zero-setup local NoSQL development, plus optional MongoDB and PostgreSQL adapters.

## Run locally (no database service needed)

1. Run `npm install`, then `npm run dev`.
2. Open the URL printed by Astro, usually `http://localhost:4321`.

Todos persist as JSON documents in `.data/todos.json`. The file is created automatically and is ignored by Git.

## Use MongoDB

Set `DB_PROVIDER=mongodb`, `MONGODB_URI=mongodb://127.0.0.1:27017`, and optionally `MONGODB_DATABASE=astro_todos` in `.env`. MongoDB must be running locally. The app creates the collection on first use.

## Use PostgreSQL

Set `DB_PROVIDER=postgres` and `DATABASE_URL=postgres://user:password@localhost:5432/astro_todos` in `.env`. The app creates its `todos` table at startup/first request. Existing data is not copied automatically; each adapter uses the same todo fields (`id`, `title`, `completed`, `createdAt`).

## Commands

- `npm run dev` — local development server
- `npm run build` — production build
- `npm run preview` — preview the production build

The server adapter is enabled, so run the built app with `npm start` or deploy it to a Node.js host. Configure the selected database through environment variables in the deployment environment.
