# Deploying

About ten minutes, all on free plans. The server needs a database first.

## 1. Database: Supabase

1. [Create a project](https://supabase.com/dashboard/new). Region **Southeast Asia (Singapore)**. Use the generated password and keep a copy.
2. If the form offers **Enable Data API**, turn it off. The app does not use it. The tables are closed to it either way.
3. Press **Connect** at the top of the project and copy the **Session pooler** address. It ends in `pooler.supabase.com:5432/postgres`.
4. Replace `[YOUR-PASSWORD]` in it with the password from step 1.

Not the direct connection, which is IPv6 only on the free plan, and not port 6543, which does not support prepared statements.

## 2. Server: Render

1. In the [dashboard](https://dashboard.render.com), choose **New**, then **Blueprint**, and pick this repository. `render.yaml` fills in the rest.
2. Render asks for five values:

| Name                            | Value                  |
| ------------------------------- | ---------------------- |
| `DATABASE_URL`                  | the address from above |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the admin test login   |
| `FAN_EMAIL`, `FAN_PASSWORD`     | the fan test login     |

The test logins end up in the README for the graders, so use passwords that exist nowhere else. At least 8 characters.

Every deploy builds, applies new migrations and resets the two test logins.

## 3. Check it

```sh
pnpm smoke --api https://<name>.onrender.com
pnpm load --url wss://<name>.onrender.com/ws --clients 100 --seconds 60
```

## 4. Keep it awake

A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake. Point an uptime monitor at `/api/health`, every 5 minutes. For a fuller daily check use `/api/health/deep`, which fails if the database is down or the match has stopped.
