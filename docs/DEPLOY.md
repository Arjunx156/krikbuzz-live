# Deploying

About fifteen minutes, all on free plans. The server needs a database first, and the website needs the server.

## 1. Database: Supabase

1. [Create a project](https://supabase.com/dashboard/new). Region **Southeast Asia (Singapore)**. Use the generated password and keep a copy.
2. If the form offers **Enable Data API**, turn it off. The app does not use it. The tables are closed to it either way.
3. Press **Connect** at the top of the project and copy the **Session pooler** address. It ends in `pooler.supabase.com:5432/postgres`.
4. Delete `:[YOUR-PASSWORD]` from it. The password is stored on its own, so it never has to be escaped to fit in a URL.

Not the direct connection, which is IPv6 only on the free plan, and not port 6543, which does not support prepared statements.

## 2. Server: Render

1. In the [dashboard](https://dashboard.render.com), choose **New**, then **Blueprint**, and pick this repository. `render.yaml` fills in the rest.
2. Render asks for two values: `DATABASE_URL`, the address from above, and `PGPASSWORD`, the database password.

It also asks for `GROQ_API_KEY` and `GEMINI_API_KEY`. Both are optional. If the service already exists, Render does not ask again: add them by hand in the **Environment** tab. Free keys come from [Groq](https://console.groq.com/keys) and [Google AI Studio](https://aistudio.google.com/apikey). Check the limits on your own account page, and if they differ from `.env.example`, set `GROQ_RPM`, `GROQ_RPD`, `GEMINI_RPM` and `GEMINI_RPD` as well.

Render makes up the passwords for the two test logins. Read them in the service's **Environment** tab when the README needs them.

Free hours are shared by every service in a Render workspace: 750 a month, and this server alone uses up to 744. Nothing else in the workspace can be kept awake.

Every deploy builds, applies new migrations and resets the two test logins.

## 3. Website: Vercel

1. Import this repository and set the root directory to `apps/web`. `vercel.json` there keeps the pages in Singapore, next to the server.
2. Add two environment variables: `NEXT_PUBLIC_API_URL`, the server's address, and `NEXT_PUBLIC_SITE_URL`, the website's own. They are built into the pages, so a change needs a new deploy.
3. Put the website's address in `CORS_ORIGINS` in `render.yaml`, or browsers will refuse to talk to the server.

## 4. Check it

```sh
pnpm smoke --api https://<name>.onrender.com
pnpm load --url wss://<name>.onrender.com/ws --clients 100 --seconds 60
```

## 5. Keep it awake

A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake. The database can visit it every 5 minutes instead of a separate monitoring service. Run this once in Supabase's **SQL Editor**, with your own address:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('keep-krikbuzz-awake', '*/5 * * * *', $$
  select net.http_get(url := 'https://<name>.onrender.com/api/health', timeout_milliseconds := 90000)
$$);
```

See the last few answers with `select created, status_code from net._http_response order by created desc limit 5;`, and stop it with `select cron.unschedule('keep-krikbuzz-awake');`. It is not a migration, because the local database has neither extension.

This keeps the server up but tells nobody when it is down. For a fuller daily check use `/api/health/deep`, which fails if the database is down or the match has stopped.
