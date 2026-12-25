# Krikbuzz Live

A cricket match that never stops. One ball every 2.5 seconds, sent to every fan over a plain WebSocket, and if your train goes through a tunnel you come back to every delivery you missed, in order.

Predict how many runs the next over goes for, talk to the other fans, and ask the scorecard a question. It answers from this match's data or not at all. Press the bell and a wicket finds you with the page closed. Put it on your home screen and it opens with no signal.

The match is simulated. Every team and player is invented.

**Watch it:** [krikbuzz-match.vercel.app](https://krikbuzz-match.vercel.app/match/demo). No login needed.

**The server:** [krikbuzz-api-pd23.onrender.com](https://krikbuzz-api-pd23.onrender.com/api/matches), and [how it is doing right now](https://krikbuzz-match.vercel.app/status).
The REST API also answers at the address of the site. The WebSocket is only on the server: `wss://krikbuzz-api-pd23.onrender.com/ws?matchId=demo`.

[![Tests](https://github.com/Arjunx156/krikbuzz-live/actions/workflows/ci.yml/badge.svg)](https://github.com/Arjunx156/krikbuzz-live/actions/workflows/ci.yml) [![Uptime](https://github.com/Arjunx156/krikbuzz-live/actions/workflows/uptime.yml/badge.svg)](https://github.com/Arjunx156/krikbuzz-live/actions/workflows/uptime.yml)

<p align="center">
  <img src="docs/match.webp" width="640" alt="Two phones watching the same match. A six lands on both at once. One of them predicts the next over and asks who the top scorer is. Then a wicket falls, on both.">
</p>

## Test logins

You can play without these: the first time you predict, chat or ask, you get a guest account with a name like "Silly Point 62". The admin can also run the match, at [/admin](https://krikbuzz-match.vercel.app/admin).

Fan, `fan@example.com`:

```text
lZcSK96fsvXpyML1r5fhad1wFP2+baeeMQcS+iFoZug=
```

Admin, `admin@example.com`:

```text
6aI4bu95WZQ8cjDxCnU2iyElQOjVx/104EZTUMvOb5I=
```

## What works

"Live" means you can try it on the links above.

|       | Feature                                                      | Status         | How to check on the live link                                                                                                                                                                                                   |
| ----- | ------------------------------------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1    | Sign up, log in, fan and admin roles                         | Live           | Log in with either account above. A fan gets `403` from `/simulate`, and nobody logged in gets `401`                                                                                                                            |
| M2    | Ball-by-ball feed with a correct score                       | Live           | [The match](https://krikbuzz-match.vercel.app/match/demo). For the API, take `lastSeq` from [`/api/matches`](https://krikbuzz-api-pd23.onrender.com/api/matches) and ask `/api/matches/demo/balls?since=` a few balls before it |
| M3    | Every ball to every fan within a second, replay on reconnect | Live           | Turn flight mode on for ten seconds and off again, or `pnpm load --url wss://krikbuzz-api-pd23.onrender.com/ws --clients 100 --seconds 180`                                                                                     |
| M4    | Predictions and leaderboard                                  | Live           | Pick a box in Predict and wait for that over to finish                                                                                                                                                                          |
| M5    | Fan chat with moderation                                     | Live           | Send six messages quickly for a `429`, or an insult for a `422`                                                                                                                                                                 |
| M6    | AI commentary and Ask the match                              | Live           | Lines a model wrote are marked "AI". Ask "Who is the top scorer?", open the working, then ask "Who will win?"                                                                                                                   |
| M7    | Web client for phones and laptops                            | Live           | [Open it](https://krikbuzz-match.vercel.app) on a phone                                                                                                                                                                         |
| G1    | Two servers with Redis                                       | Done, not live | `docker compose --profile two up --build`, then kill one. The live site runs one server, because [one is enough and it is one thing less to fail](ARCHITECTURE.md#two-servers-one-match)                                        |
| G2    | Three highlights after each innings                          | Live           | In the feed when an innings ends, or at [`GET /api/matches/demo/highlights`](https://krikbuzz-api-pd23.onrender.com/api/matches/demo/highlights)                                                                                |
| Bonus | Push notifications for wickets                               | Live           | Press the bell at the top of the match, then close the tab. Not in a private window: browsers have no notifications there. On an iPhone, add the site to the home screen first                                                  |
| Bonus | Offline scorecard                                            | Live           | Open the match, turn on flight mode and reload                                                                                                                                                                                  |
| Bonus | Voice Ask                                                    | Live           | Press the microphone in Ask, in Chrome, Edge or Safari. The browser's own speech service does the listening                                                                                                                     |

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

Want to see two servers share one match? Stop `pnpm dev` and run `docker compose --profile two up --build`. They take its place on port 8080, with nginx in front.

The AI needs no key to run. Without one, commentary comes from a set of phrases, Ask answers the common questions with code, and chat relies on its word filter. Put a free key from [Groq](https://console.groq.com/keys) or [Google AI Studio](https://aistudio.google.com/apikey) in `.env` and models take over from there.

| Command                                  | What it does                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm test`                              | All 693 tests. The contract tests start real servers on fresh Postgres databases     |
| `pnpm test:e2e`                          | Uses the site in a real Chrome, as a phone and as a laptop. Needs `pnpm build` first |
| `pnpm typecheck`, `pnpm lint`            | Strict types, lint and formatting                                                    |
| `pnpm smoke --api <url>`                 | Calls every endpoint on a running server                                             |
| `pnpm load --url <ws url> --clients 100` | The realtime test below                                                              |
| `pnpm eval:live --api <url>`             | Quizzes the live AI and marks the answers itself                                     |
| `pnpm secrets:scan`                      | Looks for secrets in the whole history                                               |

The cloth, the shirts, the badges, the ground and the balls are drawn by the four `scripts/draw-*.py`. The first lines of each say how to run it.

## How fast it is

100 clients against the live server in Singapore for three minutes, with predictions, chat and AI all running. A third of the way in, 20 of them lose their connection for three balls and come back. Both runs are from Dec 25.

|                                   | From a laptop in India | From GitHub's network | Limit            |
| --------------------------------- | ---------------------- | --------------------- | ---------------- |
| Balls delivered                   | 7,550                  | 7,655                 |                  |
| Missing, repeated or out of order | 0                      | 0                     | 0                |
| Delivery time, p50 / p95 / p99    | 71 / 80 / 92 ms        | 124 / 130 / 133 ms    | p95 under 300 ms |
| Slowest single delivery           | 370 ms                 | 348 ms                | 1000 ms          |
| Longest wait between two balls    | 2.5 s                  | 2.5 s                 | 3 s              |
| Slowest catch-up after a drop     | 99 ms                  | 241 ms                | 1000 ms          |
| 50 balls to someone arriving late | 175 ms                 | 479 ms                | 1000 ms          |

The laptop is on Wi-Fi, so its numbers move around. Half an hour earlier its slowest delivery took 551 ms, and in the very first run, on Dec 21, one ball was 9.7 seconds late. [How we know that was the Wi-Fi](docs/WALKTHROUGH_NOTES.md#8-a-ball-took-97-seconds-to-arrive-dec-21).

Checking a password is slow on purpose, so that a stolen list of them is worth little. When ten people log in to the live server at the same instant, the last of them waits 5 s, and the match goes on: the longest gap between two balls was 2.6 s.

How big can the crowd get? In a container as small as the free plan, one server got every ball to 1,000 fans in about half a second, and two servers did it in 185 ms. [docs/SCALING.md](docs/SCALING.md) has the whole table, and what happened when servers were killed under 100 fans.

## How it works

A pure cricket engine decides each ball. The simulator stores it in Postgres, and only then does the hub send it to everyone, so nobody sees a ball that a refresh would lose. Reconnecting fans join the room first and read history second, which is what makes the replay exact.

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagrams, the protocol and the trade-offs. [docs/SCALING.md](docs/SCALING.md) covers what breaks first at 100,000 fans, and [docs/DEPLOY.md](docs/DEPLOY.md) gets it online.

## How the AI is kept honest

- **It never sees a question and a blank page.** For Ask, a model may only pick lookups from a fixed list and then word what they returned. The lookups are ordinary code over the stored balls.
- **Everything it writes is checked.** Each number and each player's name must be in the data the text was written from. If one is not, Ask refuses and commentary falls back to our own phrase.
- **It says no.** Who will win, real players, the weather: "I can only answer from this match's data, and it doesn't cover that."
- **The score never waits for it.** A ball goes out first. Its line of commentary follows when it is ready, and lines a model wrote are marked "AI".
- **It stays inside free limits.** The server counts its own calls, writes three balls at a time, keeps part of the allowance for questions and chat, and moves to the second provider when the first is busy.

`pnpm eval:live` puts that to the test. It asks the live server 40 questions about the match being played, one of them in Hindi, and works out the right answers itself, from the balls: 21 that code should answer, 4 that need a model and 15 that must be refused. The last run, on Dec 25, got 40 of 40. The one before it got 34, because testing had used up the day's free calls: six questions were told "I can't answer that one right now", and none got a wrong answer. Questions now have a bigger share of those calls, and a third model to go to.

## How the brief was read

- `over` is 0-based everywhere in the API, so a ball shown as `15.3` has `over: 15`.
- The sixth legal ball of an over shows as `16.0`, never `15.6`.
- When an innings ends, the next ball is the first of the next innings, and the same goes for the next match. There is no break to wait through.
- `/balls` returns at most 1000 balls. If there are more, `nextSince` says where to carry on.
- "Before each over" means one over ahead: over 8 opens for predictions when over 7 starts, and locks when its own first ball is bowled. The gap between two overs is one ball, 2.5 seconds, which is too short to choose in. `predictionWindow` in `GET /api/matches` says which over is open.
- The runs in an over include extras.
- "3 for the next one" means the bucket next to the right one. If an over goes for 6-10, both of the others are next to it.
- The leaderboard is for the match being played. After a new match starts, the last table stays up until somebody scores.
- Signup and login each allow 30 attempts a minute per address, and Ask allows 20 questions a minute per fan.
- An empty `/simulate` request from an admin makes sure the match is running.

## AI usage log

| Date   | Tool                                | What it was asked to do                                        | What came out                                             | What changed along the way, and why                                                                                                                                                                                                                                   |
| ------ | ----------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dec 21 | Claude Code                         | Build the cricket engine from a written spec of rules and odds | `apps/server/src/sim`, `packages/shared`                  | Random numbers are reseeded after a restart, so a resumed match does not repeat its opening overs                                                                                                                                                                     |
| Dec 21 | Claude Code                         | Write the WebSocket hub with replay                            | `apps/server/src/realtime`                                | The first version passed its tests even when broken on purpose. The replay loop was simplified and a missing test added                                                                                                                                               |
| Dec 21 | Claude Code                         | Add auth and roles                                             | `apps/server/src/auth`                                    | `bcryptjs` was swapped for `bcrypt` after ten logins stopped the match for 9.8 s                                                                                                                                                                                      |
| Dec 21 | Claude Code                         | Write a 100-client load test                                   | `scripts/load-test.ts`                                    | It missed late balls and once reported a negative latency. Both were fixed                                                                                                                                                                                            |
| Dec 21 | Claude Code                         | Compare free databases and prepare for Supabase                | `apps/server/src/db/pool.ts`, `render.yaml`               | Neon was the first plan, but its free hours run out mid-January. Supabase needed a pinned certificate and closed tables                                                                                                                                               |
| Dec 21 | Claude Code                         | Check that no player shares a name with a real person          | `apps/server/src/sim/players.ts`                          | Two names were replaced                                                                                                                                                                                                                                               |
| Dec 21 | Claude Code                         | Deploy to Render and test the live link                        | `render.yaml`, `scripts/load-test.ts`                     | One ball arrived 9.7 s late. The load test now says whether the server or a client's connection was to blame                                                                                                                                                          |
| Dec 22 | Claude Code                         | Build the web client from the design in the project spec       | A dark dashboard with cards                               | Thrown away the same day. It looked like any other app, so the brief changed: you should be able to watch the match, not read about it                                                                                                                                |
| Dec 22 | Claude Code                         | Start again as motion graphics                                 | `apps/web/lib/stage`, `apps/web/components`               | Every delivery is drawn from its ball data, and any ball can be played again. Two fixes to the change from poster to match, which first opened on an empty ground                                                                                                     |
| Dec 23 | Claude Code                         | Make the drawing look better                                   | `apps/web/lib/stage`, `Portrait.tsx`, `globals.css`       | Lit players, a crowd, umpires and a pattern for each team. The drawing code then held up the score, so it now loads after it                                                                                                                                          |
| Dec 23 | Claude Code                         | Take the drawn players out and make it a score app             | `apps/web/components/match`, `lib/teams.ts`               | The drawing was good and still wrong: nobody opens a score app to watch cartoons of a match. All of it went, about 4,000 lines, and the time moved to features                                                                                                        |
| Dec 23 | Claude Code, Figma image generation | Make the plain version look better                             | `apps/web/public`, `globals.css`                          | Four team crests and an empty floodlit ground. The first crests had see-through whites and were cut out again                                                                                                                                                         |
| Dec 23 | Claude Code                         | Predictions, leaderboard and chat                              | `apps/server/src/predictions`, `apps/server/src/chat`     | Locking comes from the last stored ball, checked again inside the insert, so there is no timer that could disagree. The word filter first blocked some clean cricket talk. Those lines are tests now                                                                  |
| Dec 23 | Claude Code                         | AI commentary, Ask and highlights that cannot invent numbers   | `apps/server/src/ai`                                      | The checker read "two sixes" as the number six and would have refused true answers                                                                                                                                                                                    |
| Dec 23 | Claude Code, Figma image generation | Make it look much better                                       | `apps/web/public`, `globals.css`, every page              | Metal crests, a ground lit in the two teams' colours, and real pictures for a four, a six and a wicket. The light theme went: it is always a night match. Text over the pictures was measured, and the spots that failed were darkened                                |
| Dec 23 | Claude Code                         | Test the pages: contrast, weight, layout shift                 | `apps/web`, `packages/shared`                             | One shared constant was pulling a 50 KB validation library into the browser. The page went from 205 to 174 KB                                                                                                                                                         |
| Dec 25 | Claude Code                         | Make it look better, with nothing that looks AI-made           | `scripts/draw-ground.py`, `globals.css`, every page       | All the generated pictures went, with the glows and the glass. The ground is now drawn by a script from real measurements, and every scoring shot is drawn on it from the ball data. The match page's Lighthouse speed score went from about 80 to between 96 and 100 |
| Dec 25 | Claude Code                         | Quiz the live AI and mark it without trusting the server       | `scripts/eval-ask.ts`                                     | It caught a model looking up the wrong innings: a true answer to another question. The model is now told which innings is on                                                                                                                                          |
| Dec 25 | Claude Code                         | Wicket alerts, an offline scorecard and a microphone for Ask   | `apps/server/src/push`, `apps/web/public/sw.js`           | A library for the service worker was planned. 90 lines do the three jobs it has here, and can be read. The tests replaced the push library, so none of them noticed that the real server did not start                                                                |
| Dec 25 | Claude Code                         | Give the page a look of its own                                | `scripts/draw-*.py`, `Cloth.tsx`, `Sewn.tsx`, `Shirt.tsx` | It was tidy and forgettable, the flags most of all. Now the page wears the shirt of the team that is batting, and the score is sewn on. Real bright prints made words hard to read, so a script checks every line of text in every shirt                              |
| Dec 25 | Claude Code                         | Test the site in a real browser                                | `apps/web/e2e`                                            | The first run found that a new guest's prediction vanished from the screen a moment after it was made                                                                                                                                                                 |
| Dec 25 | Claude Code                         | Let two servers share one match                                | `apps/server/src/realtime/bus.ts`, `docker-compose.yml`   | The plan was a leader with a lock in Redis. When a leader dies, its lock takes up to 10 s to run out, and there must be a ball every 3. The database decides who bowls instead, and Redis only passes balls on                                                        |
| Dec 25 | Claude Code                         | Find out what breaks first, with crowds and killed servers     | `docs/SCALING.md`                                         | The first draft had guessed: connections and memory. Measured, memory hardly moves and sending is what breaks                                                                                                                                                         |
| Dec 25 | Claude Code                         | Find out why Ask went quiet in the evening                     | `apps/server/src/ai/llm.ts`                               | Testing had used up the day's free calls, and commentary had taken most of them. Commentary has our own phrases to fall back on, a question has nothing, so questions now get most of the quick calls                                                                 |

## Known limits

- The free host puts the server to sleep after 15 minutes without a visitor, so the database visits it every 5 minutes. If it ever does sleep, it takes about a minute to wake and carries on from the last stored ball.
- The free host has a tenth of a processor core. That is plenty for a few hundred fans, and [too little for a few thousand](docs/SCALING.md).
- After a deploy the people watching wait about 8 seconds for the next ball. The page then gets every ball it missed, so nothing is lost.
- The AI runs on free calls, about 800 a day. When they run out, commentary uses our own phrases, Ask still answers the common questions, and the word filter guards the chat alone.
- The match page loads 194 KB of JavaScript, over the target of 170. About 150 KB of that is React and Next.js.
- Balls are kept for the newest 50 matches, a little over eight hours of play.
- The live site runs one server. A second one is [built and tested](ARCHITECTURE.md#two-servers-one-match), and would need a second free host to live on.

Engineered by [Arjun Krishnan](https://github.com/Arjunx156)
