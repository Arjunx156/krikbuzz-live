# Krikbuzz Live

A cricket match that never stops. One ball every 2.5 seconds, sent to every fan over a plain WebSocket, and if your train goes through a tunnel you come back to every delivery you missed, in order.

Predict how many runs the next over goes for, talk to the other fans, and ask the scorecard a question. It answers from this match's data or not at all. Press the bell and a wicket finds you with the page closed. Put it on your home screen and it opens with no signal.

The match is simulated. Every team and player is invented.

**Watch it:** [krikbuzz-match.vercel.app](https://krikbuzz-match.vercel.app/match/demo). No login needed.

**The server:** [krikbuzz-live-api.azurewebsites.net](https://krikbuzz-live-api.azurewebsites.net/api/matches), and [how it is doing right now](https://krikbuzz-match.vercel.app/status).
The WebSocket is `wss://krikbuzz-live-api.azurewebsites.net/ws?matchId=demo`. The API and the WebSocket also answer at the address of the site, at `/api` and `/ws`. For more than five minutes at a time, take the server's own address: Vercel ends each socket at the site after that long, and `since` brings back what was missed.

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

|       | Feature                                                      | Status         | How to check on the live link                                                                                                                                                                                                        |
| ----- | ------------------------------------------------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1    | Sign up, log in, fan and admin roles                         | Live           | Log in with either account above. A fan gets `403` from `/simulate`, and nobody logged in gets `401`                                                                                                                                 |
| M2    | Ball-by-ball feed with a correct score                       | Live           | [The match](https://krikbuzz-match.vercel.app/match/demo). For the API, take `lastSeq` from [`/api/matches`](https://krikbuzz-live-api.azurewebsites.net/api/matches) and ask `/api/matches/demo/balls?since=` a few balls before it |
| M3    | Every ball to every fan within a second, replay on reconnect | Live           | Turn flight mode on for ten seconds and off again, or `pnpm load --url wss://krikbuzz-live-api.azurewebsites.net/ws --clients 100 --seconds 180`                                                                                     |
| M4    | Predictions and leaderboard                                  | Live           | Pick a box in Predict and wait for that over to finish                                                                                                                                                                               |
| M5    | Fan chat with moderation                                     | Live           | Send six messages quickly for a `429`, or an insult for a `422`                                                                                                                                                                      |
| M6    | AI commentary and Ask the match                              | Live           | Lines a model wrote are marked "AI". Ask "Who is the top scorer?", open the working, then ask "Who will win?"                                                                                                                        |
| M7    | Web client for phones and laptops                            | Live           | [Open it](https://krikbuzz-match.vercel.app) on a phone                                                                                                                                                                              |
| G1    | Two servers with Redis                                       | Done, not live | `docker compose --profile two up --build`, then kill one. The live site runs one server, because [one is enough and it is one thing less to fail](ARCHITECTURE.md#two-servers-one-match)                                             |
| G2    | Three highlights after each innings                          | Live           | In the feed when an innings ends, or at [`GET /api/matches/demo/highlights`](https://krikbuzz-live-api.azurewebsites.net/api/matches/demo/highlights)                                                                                |
| Bonus | Push notifications for wickets                               | Live           | Press the bell at the top of the match, then close the tab. Not in a private window: browsers have no notifications there. On an iPhone, add the site to the home screen first                                                       |
| Bonus | Offline scorecard                                            | Live           | Open the match, turn on flight mode and reload                                                                                                                                                                                       |
| Bonus | Voice Ask                                                    | Live           | Press the microphone in Ask, in Chrome, Edge or Safari. The browser's own speech service does the listening                                                                                                                          |

## The hard problems, and how they are solved

A pure cricket engine decides each ball. The simulator stores it in Postgres, and only then does the hub send it to every fan. That is the easy part. These are the moments where it could break:

| What could go wrong                                                             | What happens instead                                                                                                                                                   | Where                                                                                                       |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| A ball is bowled while a returning fan is still being sent the ones they missed | The fan joins the match first, and new balls wait in a queue. The missed balls go out in order, then the queue, without the ones already sent. No gap and no repeat    | [`join()` in `hub.ts`](apps/server/src/realtime/hub.ts)                                                     |
| One slow phone holds up everybody else                                          | A ball is turned into bytes once, and sending waits for nobody. A phone that falls 1 MB behind is cut off, and gets what it missed when it reconnects                  | [`sendToRoom()` in `hub.ts`](apps/server/src/realtime/hub.ts)                                               |
| A fan sees a ball that a refresh or a restart then loses                        | Stored first, sent second. If the database fails twice, the same ball is tried again on the next beat. After a restart the match is rebuilt from the stored balls      | [`tick()` in `runner.ts`](apps/server/src/sim/runner.ts)                                                    |
| During a deploy the old and the new server both bowl                            | Every insert names the ball it follows. The database takes one of the two, and the other server picks up that ball and carries on from it                              | [`insertBall()` in `queries.ts`](apps/server/src/db/queries.ts)                                             |
| A prediction arrives just as its over starts, or twice from two tabs            | The last stored ball decides which over is open, and the insert checks that once more. A unique key allows one prediction for each fan and over                        | [`predictions/service.ts`](apps/server/src/predictions/service.ts), [`fans.ts`](apps/server/src/db/fans.ts) |
| Many people log in at once and the match stops                                  | Passwords are hashed off the main thread, one at a time. Ten logins at once used to stop the match for 9.8 s. Now the longest gap between two balls is 2.6 s           | [`password.ts`](apps/server/src/auth/password.ts)                                                           |
| Someone who is no longer an admin still has an admin's token                    | The server asks the database for the role, not the token, so it ends within a minute                                                                                   | [`guard.ts`](apps/server/src/auth/guard.ts)                                                                 |
| Other fans see an insult before it is taken down                                | It is never sent. The rate limit, the word filter and the model come first, and only then is a message stored and shown. Without a model the word filter decides alone | [`chat/service.ts`](apps/server/src/chat/service.ts)                                                        |
| A model makes up a number                                                       | Code checks every number and every name against the data it came from, [as described below](#how-the-ai-is-kept-honest)                                                | [`grounding.ts`](apps/server/src/ai/grounding.ts)                                                           |
| More fans come than one server can hold                                         | A second server shares the match through Redis. Two were tested with 1,000 fans, and each was killed in turn with 100 fans watching                                    | [`SCALING.md`](docs/SCALING.md)                                                                             |

[ARCHITECTURE.md](ARCHITECTURE.md) has the diagrams, the protocol and the trade-offs. [docs/SCALING.md](docs/SCALING.md) says what breaks first at 100,000 fans. [docs/WALKTHROUGH_NOTES.md](docs/WALKTHROUGH_NOTES.md) has every bug on the way, with its cause and the commit that fixed it, and [docs/DEPLOY.md](docs/DEPLOY.md) gets it online.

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
| `pnpm test`                              | All 705 tests. The contract tests start real servers on fresh Postgres databases     |
| `pnpm test:e2e`                          | Uses the site in a real Chrome, as a phone and as a laptop. Needs `pnpm build` first |
| `pnpm typecheck`, `pnpm lint`            | Strict types, lint and formatting                                                    |
| `pnpm smoke --api <url>`                 | Calls every endpoint on a running server                                             |
| `pnpm load --url <ws url> --clients 100` | The realtime test below                                                              |
| `pnpm eval:live --api <url>`             | Quizzes the live AI and marks the answers itself                                     |
| `pnpm secrets:scan`                      | Looks for secrets in the whole history                                               |

## How fast it is

100 clients against the live server in Malaysia for three minutes, with predictions, chat and AI all running. A third of the way in, 20 of them lose their connection for three balls and come back. Both runs are from Dec 26.

|                                   | From a laptop in India | From GitHub's network | Limit            |
| --------------------------------- | ---------------------- | --------------------- | ---------------- |
| Balls delivered                   | 7,750                  | 7,550                 |                  |
| Missing, repeated or out of order | 0                      | 0                     | 0                |
| Delivery time, p50 / p95 / p99    | 69 / 117 / 159 ms      | 92 / 125 / 254 ms     | p95 under 300 ms |
| Slowest single delivery           | 845 ms                 | 255 ms                | 1000 ms          |
| Longest wait between two balls    | 2.5 s                  | 2.5 s                 | 3 s              |
| Slowest catch-up after a drop     | 34 ms                  | 21 ms                 | 1000 ms          |
| 50 balls to someone arriving late | 106 ms                 | 175 ms                | 1000 ms          |

The laptop is on Wi-Fi, so its slowest delivery moves around. The day before it was 370 ms, and in the very first run, on Dec 21, one ball was 9.7 seconds late. [How we know that was the Wi-Fi](docs/WALKTHROUGH_NOTES.md#8-a-ball-took-97-seconds-to-arrive-dec-21).

Checking a password is slow on purpose, so that a stolen list of them is worth little. When ten people log in to the live server at the same instant, the last of them waits 2.8 s, and the match goes on: the longest gap between two balls was 2.6 s.

How big can the crowd get? In a container as small as the free plan, one server got every ball to 1,000 fans in about half a second, and two servers did it in 185 ms. [docs/SCALING.md](docs/SCALING.md) has the whole table, and what happened when servers were killed under 100 fans.

## How the AI is kept honest

- **It never sees a question and a blank page.** For Ask, a model may only pick lookups from a fixed list and then word what they returned. The lookups are ordinary code over the stored balls.
- **Everything it writes is checked.** Each number and each player's name must be in the data the text was written from. If one is not, Ask refuses and commentary falls back to our own phrase.
- **It says no.** Who will win, real players, the weather: "I can only answer from this match's data, and it doesn't cover that."
- **The score never waits for it.** A ball goes out first. Its line of commentary follows when it is ready, and lines a model wrote are marked "AI".
- **It stays inside free limits.** The server counts its own calls, writes three balls at a time, keeps part of the allowance for questions and chat, and moves to the second provider when the first is busy.

`pnpm eval:live` puts that to the test. It asks the live server 40 questions about the match being played, one of them in Hindi, and works out the right answers itself, from the balls: 21 that code should answer, 4 that need a model and 15 that must be refused. The last two runs, on Dec 25 and 26, got 40 of 40. The one before them got 34, because testing had used up the day's free calls: six questions were told "I can't answer that one right now", and none got a wrong answer. Questions now have a bigger share of those calls, and a third model to go to.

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

| Date         | Tool                                | What it was asked to do                                                             | What came out                                           | What changed along the way, and why                                                                                                                                                                                                                                                               |
| ------------ | ----------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dec 21       | Claude Code                         | Build the cricket engine from a written spec of rules and odds                      | `apps/server/src/sim`, `packages/shared`                | Random numbers are reseeded after a restart, so a resumed match does not repeat its opening overs                                                                                                                                                                                                 |
| Dec 21       | Claude Code                         | Write the WebSocket hub with replay                                                 | `apps/server/src/realtime`                              | The first version passed its tests even when broken on purpose. The replay loop was simplified and a missing test added                                                                                                                                                                           |
| Dec 21       | Claude Code                         | Keep two servers from bowling the same match                                        | `apps/server/src/db/queries.ts`                         | The host starts a new server before it stops the old one, so for a minute there would have been two bowlers. Each insert now names the ball it follows, and the database turns the second one down                                                                                                |
| Dec 21       | Claude Code                         | Add auth and roles                                                                  | `apps/server/src/auth`                                  | `bcryptjs` was swapped for `bcrypt` after ten logins stopped the match for 9.8 s                                                                                                                                                                                                                  |
| Dec 21       | Claude Code                         | Write a 100-client load test                                                        | `scripts/load-test.ts`                                  | It missed late balls and once reported a negative latency. Both were fixed                                                                                                                                                                                                                        |
| Dec 21       | Claude Code                         | Compare free databases and prepare for Supabase                                     | `apps/server/src/db/pool.ts`, `render.yaml`             | Neon was the first plan, but its free hours run out mid-January. Supabase needed a pinned certificate and closed tables                                                                                                                                                                           |
| Dec 21       | Claude Code                         | Check that no player shares a name with a real person                               | `apps/server/src/sim/players.ts`                        | Two names were replaced                                                                                                                                                                                                                                                                           |
| Dec 21       | Claude Code                         | Deploy to Render and test the live link                                             | `render.yaml`, `scripts/load-test.ts`                   | One ball arrived 9.7 s late. The load test now says whether the server or a client's connection was to blame                                                                                                                                                                                      |
| Dec 22       | Claude Code                         | Find out why every deploy froze the fans for 12 s                                   | `apps/web/lib/ws.ts`                                    | Two fixes on the server worked on a laptop and changed nothing on the host, probably because its proxy keeps old connections open. The client now treats 6 s of silence as a lost connection, reconnects, and gets what it missed                                                                 |
| Dec 22 to 25 | Claude Code, Figma image generation | Build the web client                                                                | `apps/web`                                              | It adds up the score with the same shared code as the server, so the two cannot disagree. One shared constant was pulling a 50 KB validation library into the browser, and now has a file of its own. Earlier versions of the pages were replaced, and none of Figma's pictures is in the app now |
| Dec 23       | Claude Code                         | Predictions, leaderboard and chat                                                   | `apps/server/src/predictions`, `apps/server/src/chat`   | Locking comes from the last stored ball, checked again inside the insert, so there is no timer that could disagree. The word filter first blocked some clean cricket talk. Those lines are tests now                                                                                              |
| Dec 23       | Claude Code                         | AI commentary, Ask and highlights that cannot invent numbers                        | `apps/server/src/ai`                                    | The checker read "two sixes" as the number six and would have refused true answers                                                                                                                                                                                                                |
| Dec 25       | Claude Code                         | Quiz the live AI and mark it without trusting the server                            | `scripts/eval-ask.ts`                                   | It caught a model looking up the wrong innings: a true answer to another question. The model is now told which innings is on                                                                                                                                                                      |
| Dec 25       | Claude Code                         | Wicket alerts, an offline scorecard and a microphone for Ask                        | `apps/server/src/push`, `apps/web/public/sw.js`         | A library for the service worker was planned. 90 lines do the three jobs it has here, and can be read. The tests replaced the push library, so none of them noticed that the real server did not start                                                                                            |
| Dec 25       | Claude Code                         | Test the site in a real browser                                                     | `apps/web/e2e`                                          | The first run found that a new guest's prediction vanished from the screen a moment after it was made                                                                                                                                                                                             |
| Dec 25       | Claude Code                         | Let two servers share one match                                                     | `apps/server/src/realtime/bus.ts`, `docker-compose.yml` | The plan was a leader with a lock in Redis. When a leader dies, its lock takes up to 10 s to run out, and there must be a ball every 3. The database decides who bowls instead, and Redis only passes balls on                                                                                    |
| Dec 25       | Claude Code                         | Find out why fans got balls late during a deploy                                    | `apps/server/src/sim/runner.ts`                         | The delivery times looked perfect, because they were counted from when a server passed a ball on, not from when it was bowled. A new server also took over at once, and now it lets the old one finish                                                                                            |
| Dec 25       | Claude Code                         | Find out what breaks first, with crowds and killed servers                          | `docs/SCALING.md`                                       | The first draft had guessed: connections and memory. Measured, memory hardly moves and sending is what breaks                                                                                                                                                                                     |
| Dec 25       | Claude Code                         | Find out why Ask went quiet in the evening                                          | `apps/server/src/ai/llm.ts`                             | Testing had used up the day's free calls, and commentary had taken most of them. Commentary has our own phrases to fall back on, a question has nothing, so questions now get most of the quick calls                                                                                             |
| Dec 25       | Claude Code                         | Find out why one browser test failed once and then passed                           | `apps/web/lib/api.ts`                                   | It was a real bug. When the time ran out halfway through an answer, the page took an empty object for a match and crashed. Half an answer now counts as none                                                                                                                                      |
| Dec 26       | Claude Code                         | Move the live server to a host that will not switch it off                          | `deploy/azure.sh`, `apps/server/src/net.ts`             | The login limit could be fooled on the new host with a made-up address, which only showed when it was tried there. It now reads the one header that the host always overwrites                                                                                                                    |
| Dec 26       | Claude Code, two agents             | Check that the new server does everything the old one did, then check each other    | `apps/server/src/db/fans.ts`, `apps/server/src/zip.ts`  | The first round passed with both servers on time. In the second one an agent held a server still for a few seconds and found that points could go to an over that had only begun. That bug was older than the move. A test now makes a server late                                                |
| Dec 27       | Claude Code                         | Find out why the last check was red after a change to the README only               | `apps/server/test/twoServers.test.ts`                   | The test was wrong and the server right: it compared the result of an over with the half of it that its fan had seen. Repeating it 42 times under load showed that, a second run on GitHub would only have hidden it                                                                              |
| Dec 27       | Claude Code                         | Make sure that a tester who only has the address of the site finds everything there | `apps/web/app/ws/route.ts`                              | The site passed the API on but not the WebSocket. Its rewrites cannot do that, which an earlier comment had taken for the end of it. Vercel's functions can since October, so a small route now hands every message through                                                                       |

## Known limits

- The server runs on the smallest Azure plan that never sleeps, paid for with student credit. Until Dec 26 it was on Render's free plan, whose hours would have [run out before New Year](docs/WALKTHROUGH_NOTES.md#36-the-free-host-was-about-to-switch-us-off-dec-26).
- One core is plenty for a few hundred fans, and [too little for a hundred thousand](docs/SCALING.md).
- After a deploy the people watching wait about 8 seconds for the next ball. The page then gets every ball it missed, so nothing is lost.
- The AI runs on free calls, about 800 a day. When they run out, commentary uses our own phrases, Ask still answers the common questions, and the word filter guards the chat alone.
- The match page loads 194 KB of JavaScript, over the target of 170. About 150 KB of that is React and Next.js.
- Balls are kept for the newest 50 matches, a little over eight hours of play.
- The live site runs one server. A second one is [built and tested](ARCHITECTURE.md#two-servers-one-match), and is how the server moved from Render to Azure without missing a ball.

Engineered by [Arjun Krishnan](https://github.com/Arjunx156)
