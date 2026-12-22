# Krikbuzz Live

A cricket match that never stops. One ball every 2.5 seconds, sent to every fan over a plain WebSocket, and if your train goes through a tunnel you come back to every delivery you missed, in order.

The match is simulated. Every team and player is invented.

**Live API:** [krikbuzz-api-pd23.onrender.com](https://krikbuzz-api-pd23.onrender.com/api/matches) ([status](https://krikbuzz-api-pd23.onrender.com/api/status))

**Where it stands (Dec 23):** the server is live and tested over the internet. The web client runs on your own machine and goes online next. This page only claims what runs today.

## What works

|       | Feature                                                      | Status                | How to check                                                                                                    |
| ----- | ------------------------------------------------------------ | --------------------- | --------------------------------------------------------------------------------------------------------------- |
| M1    | Sign up, log in, fan and admin roles                         | Live                  | `pnpm smoke --api https://krikbuzz-api-pd23.onrender.com`: a fan gets `403` on `/simulate`, no token gets `401` |
| M2    | Ball-by-ball feed with a correct score                       | Live                  | [`GET /api/matches/demo/balls?since=0`](https://krikbuzz-api-pd23.onrender.com/api/matches/demo/balls?since=0)  |
| M3    | Every ball to every fan within a second, replay on reconnect | Live                  | `pnpm load --url wss://krikbuzz-api-pd23.onrender.com/ws --clients 100 --seconds 60`                            |
| M4    | Predictions and leaderboard                                  | Not started           |                                                                                                                 |
| M5    | Fan chat with moderation                                     | Not started           |                                                                                                                 |
| M6    | AI commentary and Ask the match                              | Not started           |                                                                                                                 |
| M7    | Mobile web client                                            | Built, not online yet | Run it as below and open `http://localhost:3000`                                                                |
| G1    | Two servers with Redis                                       | Not started           |                                                                                                                 |
| G2    | AI innings summary                                           | Not started           |                                                                                                                 |
| Bonus | Offline scorecard, wicket notifications, voice Ask           | Not started           |                                                                                                                 |

## Run it

You need Node 22 or newer, pnpm and Docker.

```sh
cp .env.example .env
pnpm install
pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev
```

Open `http://localhost:3000` and the match is already on. The API is on `http://localhost:8080`.

The seed creates one admin and one fan, using the emails and passwords in your `.env`.

| Command                                  | What it does                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm test`                              | Every test. The contract tests start real servers on fresh Postgres databases |
| `pnpm typecheck`, `pnpm lint`            | Strict types, lint and formatting                                             |
| `pnpm smoke --api <url>`                 | Calls every endpoint on a running server                                      |
| `pnpm load --url <ws url> --clients 100` | The realtime test below                                                       |
| `pnpm secrets:scan`                      | Looks for secrets in the whole history                                        |

## How fast it is

100 clients for 60 seconds against the live server in Singapore. A third of the way in, 20 of them lose their connection for three balls and come back.

| Measured Dec 21                   | From GitHub's network | From a laptop in India | Limit            |
| --------------------------------- | --------------------- | ---------------------- | ---------------- |
| Balls delivered                   | 2,855                 | 2,950                  |                  |
| Missing, repeated or out of order | 0                     | 0                      | 0                |
| Delivery time, p50 / p95 / p99    | 120 / 128 / 138 ms    | 90 / 252 / 422 ms      | p95 under 300 ms |
| Slowest single delivery           | 163 ms                | **1,522 ms**           | 1000 ms          |
| Longest wait between two balls    | 2.5 s                 | 2.5 s                  | 3 s              |
| Slowest catch-up after a drop     | 7 ms                  | 74 ms                  | 1000 ms          |
| 50 balls to someone arriving late | 242 ms                | 150 ms                 | 1000 ms          |

The laptop misses one limit. Its connection was dropping about 2% of packets, and one client in the hundred waited for a resend. The other clients show the server sent on time: the first of them had every ball within 147 ms. An earlier run from the same laptop was worse, with a p95 of 435 ms and one ball 9.7 s late. [How the two causes were told apart](docs/WALKTHROUGH_NOTES.md#8-a-ball-took-97-seconds-to-arrive-dec-21).

Ten people logging in at the same instant is the heaviest thing a small server is asked to do. On the live one the longest wait between two balls during that was 2.6 s, and the last of the ten logins took 5 s.

## How it works

A pure cricket engine decides each ball. The simulator stores it in Postgres, and only then does the hub send it to everyone, so nobody sees a ball that a refresh would lose. Reconnecting fans join the room first and read history second, which is what makes the replay exact.

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagrams, the protocol and the trade-offs. [docs/SCALING.md](docs/SCALING.md) covers what breaks first at 100,000 fans, and [docs/DEPLOY.md](docs/DEPLOY.md) gets it online.

## How the brief was read

- `over` is 0-based everywhere in the API, so a ball shown as `15.3` has `over: 15`.
- The sixth legal ball of an over shows as `16.0`, never `15.6`.
- When an innings ends, the next ball is the first of the next innings, and the same goes for the next match. There is no break to wait through.
- `/balls` returns at most 1000 balls. If there are more, `nextSince` says where to carry on.
- Signup and login each allow 10 attempts a minute per address.
- An empty `/simulate` request from an admin makes sure the match is running.

## AI usage log

| Date   | Tool        | What it was asked to do                                        | What came out                                       | What changed along the way, and why                                                                                                                               |
| ------ | ----------- | -------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dec 21 | Claude Code | Build the cricket engine from a written spec of rules and odds | `apps/server/src/sim`, `packages/shared`            | Random numbers are reseeded after a restart, so a resumed match does not repeat its opening overs                                                                 |
| Dec 21 | Claude Code | Write the WebSocket hub with replay                            | `apps/server/src/realtime`                          | The first version passed its tests even when broken on purpose. The replay loop was simplified and a missing test added                                           |
| Dec 21 | Claude Code | Add auth and roles                                             | `apps/server/src/auth`                              | `bcryptjs` was swapped for `bcrypt` after ten logins stopped the match for 9.8 s                                                                                  |
| Dec 21 | Claude Code | Write a 100-client load test                                   | `scripts/load-test.ts`                              | It missed late balls and once reported a negative latency. Both were fixed                                                                                        |
| Dec 21 | Claude Code | Compare free databases and prepare for Supabase                | `apps/server/src/db/pool.ts`, `render.yaml`         | Neon was the first plan, but its free hours run out mid-January. Supabase needed a pinned certificate and closed tables                                           |
| Dec 21 | Claude Code | Check that no player shares a name with a real person          | `apps/server/src/sim/players.ts`                    | Two names were replaced                                                                                                                                           |
| Dec 21 | Claude Code | Deploy to Render and test the live link                        | `render.yaml`, `scripts/load-test.ts`               | One ball arrived 9.7 s late. The load test now says whether the server or a client's connection was to blame                                                      |
| Dec 22 | Claude Code | Build the web client from the design in the project spec       | A dark dashboard with cards                         | Thrown away the same day. It looked like any other app, so the brief changed: you should be able to watch the match, not read about it                            |
| Dec 22 | Claude Code | Start again as motion graphics                                 | `apps/web/lib/stage`, `apps/web/components`         | Every delivery is drawn from its ball data, and any ball can be played again. Two fixes to the change from poster to match, which first opened on an empty ground |
| Dec 23 | Claude Code | Make the drawing look better                                   | `apps/web/lib/stage`, `Portrait.tsx`, `globals.css` | Lit players, a crowd, umpires and a pattern for each team. The drawing code then held up the score, so it now loads after it                                      |

## Known limits

- The free host puts the server to sleep after 15 minutes without a visitor, so the database visits it every 5 minutes. If it ever does sleep, it takes about a minute to wake and carries on from the last stored ball.
- A deploy freezes connected fans for about 12 seconds. They then get every ball they missed, so nothing is lost.
- The two test logins are published here once the web client is up.
- The match page loads 178 KB of JavaScript, 8 KB over the target. About 142 KB of that is React and Next.js.
- Balls are kept for the newest 50 matches, a little over eight hours of play.
- One server process. Running several is on the list above as G1.

Engineered by [Arjun Krishnan](https://github.com/Arjunx156)
