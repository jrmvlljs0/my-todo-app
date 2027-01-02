# Daylight Todo

A small Astro todo app with a persistent JSON document store for zero-setup local NoSQL development, plus optional MongoDB and PostgreSQL adapters.

## Task workspace

Use the Tasks tab to add tasks, mark them complete, and edit notes. A task can have a date and an optional time. Use its calendar button to change or clear the schedule. The Calendar tab shows scheduled tasks by month and lets you select a day to see or add its tasks.

Dates and times are stored as local calendar values without a time zone. Existing tasks remain unscheduled until you choose a date. The interface uses daisyUI, Tailwind CSS and React inside Astro.

## Appearance

Select **Appearance** in the header to choose a template and a daisyUI theme. **Workspace** places the task form beside the list, **Focus** centers them in one column, and **Planner** opens the calendar with a daily agenda beside it on larger screens. All templates retain the Tasks and Calendar views. The selected template and theme are saved in this browser using localStorage.

The available themes are Light, Dark, Cupcake, Emerald, Corporate, Nord, Sunset, Synthwave and Forest. Theme configuration lives in `src/styles/global.css`. The [daisyUI Astro guide](https://daisyui.com/docs/install/astro/) explains the underlying setup.

## Run locally (no database service needed)

1. Run `npm install`, then `npm run dev`.
2. Open the URL printed by Astro, usually `http://localhost:4321`.

Todos persist as JSON documents in `.data/todos.json`. The file is created automatically and is ignored by Git.

## Use MongoDB

Set `DB_PROVIDER=mongodb`, `MONGODB_URI=mongodb://127.0.0.1:27017`, and optionally `MONGODB_DATABASE=astro_todos` in `.env`. MongoDB must be running locally. The app creates the collection on first use.

## Use Supabase PostgreSQL

1. In your Supabase project, open **Connect** and copy the **Transaction pooler** connection string. Use this pooler for Vercel serverless functions. Keep the URL private and replace its password placeholder with your database password.
2. In Vercel, open the project’s **Settings → Environment Variables** and add `DB_PROVIDER=postgres` and `DATABASE_URL=<your Supabase transaction pooler URI>` for Production (and Preview if you use preview deployments). Do not commit the connection string or put it in browser code.
3. Redeploy. On the first database request, the app creates the `todos` table and adds any missing notes and schedule columns automatically. The database user needs permission to create and alter this table.

For local use, put the same variables in `.env`. The Vercel runtime uses a one-connection `pg` pool and TLS. Supabase's connection guide recommends the transaction pooler for serverless workloads and explains the required pooler host and username format: https://supabase.com/docs/guides/database/connecting-to-postgres

Existing local JSON or MongoDB data is not copied automatically. Each adapter uses the same task fields, including notes and the optional schedule.

## Commands

- `npm run dev` — local development server
- `npm run build` — production build
- `npm run preview` — preview the production build

The Vercel adapter is enabled for server-rendered pages and API routes. Deploy by connecting this repository to Vercel and using the default `npm run build` command. Configure `DB_PROVIDER=postgres` and `DATABASE_URL` in Vercel project environment variables for durable production todo storage; the local JSON file store is intended for development and is not persistent across serverless deployments.
