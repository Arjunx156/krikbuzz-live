# Krikbuzz Live

A cricket match that never stops. One ball every 2.5 seconds, sent to every fan over a plain WebSocket, and if your train goes through a tunnel you come back to every delivery you missed, in order.

The match is simulated. Every team and player is invented.

**Where it stands (Dec 21):** the server is built and tested on a laptop. It is not deployed yet, and the web client comes next. This page only claims what runs today.

## What works

|       | Feature                                                      | Status              | How to check                                                       |
| ----- | ------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------ |
| M1    | Sign up, log in, fan and admin roles                         | Built, not deployed | `pnpm smoke`: a fan gets `403` on `/simulate`, no token gets `401` |
| M2    | Ball-by-ball feed with a correct score                       | Built, not deployed | `GET /api/matches/demo/balls?since=0`                              |
| M3    | Every ball to every fan within a second, replay on reconnect | Built, not deployed | `pnpm load --clients 100 --seconds 60`                             |
| M4    | Predictions and leaderboard                                  | Not started         |                                                                    |
| M5    | Fan chat with moderation                                     | Not started         |                                                                    |
| M6    | AI commentary and Ask the match                              | Not started         |                                                                    |
| M7    | Mobile web client                                            | Not started         |                                                                    |
| G1    | Two servers with Redis                                       | Not started         |                                                                    |
| G2    | AI innings summary                                           | Not started         |                                                                    |
| Bonus | Offline scorecard, wicket notifications, voice Ask           | Not started         |                                                                    |

## Run it

You need Node 22 or newer, pnpm and Docker.

```sh
cp .env.example .env
pnpm install
pnpm db:up && pnpm db:migrate && pnpm db:seed
pnpm dev
```

The API is on `http://localhost:8080` and the match is already on. To watch it:

```sh
curl localhost:8080/api/matches
```

The seed creates one admin and one fan, using the emails and passwords in your `.env`.

| Command                                  | What it does                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm test`                              | Every test. The contract tests start real servers on fresh Postgres databases |
| `pnpm typecheck`, `pnpm lint`            | Strict types, lint and formatting                                             |
| `pnpm smoke --api <url>`                 | Calls every endpoint on a running server                                      |
| `pnpm load --url <ws url> --clients 100` | The realtime test below                                                       |
| `pnpm secrets:scan`                      | Looks for secrets in the whole history                                        |

## How fast it is

100 clients for 60 seconds. At the 20-second mark, 20 of them lose their connection for three balls and come back. The server ran in a container held to 0.1 CPU and 512 MB, the size of the free host it is meant for.

| Measured Dec 21                   | Result         | Limit            |
| --------------------------------- | -------------- | ---------------- |
| Balls delivered                   | 2,750          |                  |
| Missing, repeated or out of order | 0              | 0                |
| Delivery time, p50 / p95 / p99    | 8 / 64 / 94 ms | p95 under 300 ms |
| Slowest single delivery           | 95 ms          | 1000 ms          |
| Longest wait between two balls    | 2.9 s          | 3 s              |
| Slowest catch-up after a drop     | 3 ms           | 1000 ms          |
| 50 balls to someone arriving late | 90 ms          | 1000 ms          |

The clients were on the same machine, so this is the server's share only. Real network time comes on top, and gets measured once it is deployed.

One weak spot, found on purpose: ten people logging in at the same instant on that 0.1 CPU can stretch the gap between two balls to about 3.2 seconds. [The story and the fix so far](docs/WALKTHROUGH_NOTES.md#3-ten-logins-stopped-the-match-for-98-seconds-dec-21-99df974).

## How it works

A pure cricket engine decides each ball. The simulator stores it in Postgres, and only then does the hub send it to everyone, so nobody sees a ball that a refresh would lose. Reconnecting fans join the room first and read history second, which is what makes the replay exact.

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagrams, the protocol and the trade-offs. [docs/SCALING.md](docs/SCALING.md) covers what breaks first at 100,000 fans, and [docs/DEPLOY.md](docs/DEPLOY.md) gets it online.

## How the brief was read

- `over` is 0-based everywhere in the API, so a ball shown as `15.3` has `over: 15`.
- The sixth legal ball of an over shows as `16.0`, never `15.6`.
- `/balls` returns at most 1000 balls. If there are more, `nextSince` says where to carry on.
- Signup and login each allow 10 attempts a minute per address.
- An empty `/simulate` request from an admin makes sure the match is running.

## AI usage log

| Date   | Tool        | What it was asked to do                                        | What came out                               | What changed along the way, and why                                                                                     |
| ------ | ----------- | -------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Dec 21 | Claude Code | Build the cricket engine from a written spec of rules and odds | `apps/server/src/sim`, `packages/shared`    | Random numbers are reseeded after a restart, so a resumed match does not repeat its opening overs                       |
| Dec 21 | Claude Code | Write the WebSocket hub with replay                            | `apps/server/src/realtime`                  | The first version passed its tests even when broken on purpose. The replay loop was simplified and a missing test added |
| Dec 21 | Claude Code | Add auth and roles                                             | `apps/server/src/auth`                      | `bcryptjs` was swapped for `bcrypt` after ten logins stopped the match for 9.8 s                                        |
| Dec 21 | Claude Code | Write a 100-client load test                                   | `scripts/load-test.ts`                      | It missed late balls and once reported a negative latency. Both were fixed                                              |
| Dec 21 | Claude Code | Compare free databases and prepare for Supabase                | `apps/server/src/db/pool.ts`, `render.yaml` | Neon was the first plan, but its free hours run out mid-January. Supabase needed a pinned certificate and closed tables |
| Dec 21 | Claude Code | Check that no player shares a name with a real person          | `apps/server/src/sim/players.ts`            | Two names were replaced                                                                                                 |

## Known limits

- Not deployed, so there is no live link yet.
- Balls are kept for the newest 50 matches, a little over eight hours of play.
- One server process. Running several is on the list above as G1.

Engineered by [Arjun Krishnan](https://github.com/Arjunx156)
