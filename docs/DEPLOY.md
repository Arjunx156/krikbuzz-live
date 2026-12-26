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

Groq gives each model its own allowance, so `GROQ_MODEL` is a list and three models mean three times the calls. If one of them is retired, take it off the list. Until then the server leaves it alone and asks the next one.

Render makes up the passwords for the two test logins. Read them in the service's **Environment** tab when the README needs them.

Free hours are shared by every service in a Render workspace: 750 a month, and this server alone uses up to 744. Nothing else in the workspace can be kept awake.

Every deploy builds, applies new migrations and resets the two test logins. The people watching wait about 8 seconds for the next ball, and then get every one they missed.

One server is enough here. For more than one, give them all the same `REDIS_URL`. [ARCHITECTURE.md](../ARCHITECTURE.md#two-servers-one-match) says how they share a match.

### Or on Azure, which never sleeps

Render's 750 free hours are only just enough for one server, and only if it is alone. Azure for Students gives $100 of credit for a college email address, without a card. The smallest plan that stays on, B1, takes about $13 of it a month.

1. Sign up at [azure.microsoft.com/free/students](https://azure.microsoft.com/free/students).
2. Open [shell.azure.com](https://shell.azure.com), choose **Bash**, and run:

   ```sh
   bash <(curl -fsSL https://raw.githubusercontent.com/Arjunx156/krikbuzz-live/main/deploy/azure.sh)
   ```

It asks for the database address and password, the two AI keys, the `JWT_SECRET` of an older server if there is one, and your email address. It prints the new server's address when the match is running there. It uses the container that `.github/workflows/image.yml` builds from `main`. A fork has to change the names at the top of both files.

**A new version** goes live when you run the same command again and press Enter at every question, which keeps the values as they are. A push to `main` only builds the container. Render put every push live by itself, but nothing should change under the judges because of one. To go back, put the version in front of the command, as in `VERSION=v12-1a2b3c4 bash <(curl ...)`. The [package page](https://github.com/Arjunx156/krikbuzz-live/pkgs/container/krikbuzz-server) lists them. The container applies new migrations when it starts.

**When it breaks**, Azure starts the server again. Once a minute it asks `/api/health/deep`, which fails if the database is down or the match has stopped, and three failures in a row send you an email. What the server printed is in `az webapp log tail --name krikbuzz-live-api --resource-group <group>`.

The two test logins are in the database, so a server that takes over has them. A new database gets them from `pnpm db:seed`.

Two servers can share the database while you move. Each ball is stored once, under one number, so the second server passes on what the first one bowled, about 0.3 seconds later, and takes over when the first one stops. So start the new one, point the website and `uptime.yml` at it, and only then stop the old one. If that one is on Render, also stop the job in Supabase that keeps it awake (chapter 5). Give both the same `JWT_SECRET`. It signs the logins and the wicket alerts, so with a new one everybody is logged out and has to turn their alerts on again.

Do not leave two running for longer than the move takes. Without `REDIS_URL` they do not hear each other, so a chat message reaches only the fans on the same server, and the admin's buttons only work on the one that bowls.

## 3. Website: Vercel

1. Import this repository and set the root directory to `apps/web`. `vercel.json` there keeps the pages in Singapore, next to the server.
2. Add two environment variables: `NEXT_PUBLIC_API_URL`, the server's address, and `NEXT_PUBLIC_SITE_URL`, the website's own. They are built into the pages, so a change needs a new deploy.
3. Put the website's address in `CORS_ORIGINS`, which is `SITE` in `deploy/azure.sh`, or browsers will refuse to talk to the server.

## 4. Check it

```sh
pnpm smoke --api https://<server>
pnpm load --url wss://<server>/ws --clients 100 --seconds 60
```

## 5. Keep it awake

Only Render needs this. A free service there sleeps after 15 minutes without traffic and takes about a minute to wake. The database can visit it every 5 minutes instead of a separate monitoring service. Run this once in Supabase's **SQL Editor**, with your own address:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('keep-krikbuzz-awake', '*/5 * * * *', $$
  select net.http_get(url := 'https://<name>.onrender.com/api/health', timeout_milliseconds := 90000)
$$);
```

See the last few answers with `select created, status_code from net._http_response order by created desc limit 5;`, and stop it with `select cron.unschedule('keep-krikbuzz-awake');`. It is not a migration, because the local database has neither extension.

This keeps the server up but tells nobody when it is down. `.github/workflows/uptime.yml` does that. Twice an hour it asks `/api/health/deep`, which fails if the database is down or the match has stopped, and opens the website. GitHub emails the owner of the repository when a run fails. Put your own two addresses at the top of the file.

## 6. Switch it off

After January 31 nobody needs to be woken for it.

1. Turn off **uptime** in the repository's **Actions** tab, or the emails start.
2. On Azure, delete the server with `az group delete --name <group>`, or the plan keeps using the credit. On Render, run `select cron.unschedule('keep-krikbuzz-awake');` in Supabase, so that the server may sleep.
