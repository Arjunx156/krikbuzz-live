# Architecture

One Node process does the live work: it bowls the match, stores every ball in Postgres, and sends it to every fan over a plain WebSocket. Predictions, chat, AI and wicket alerts run in the same process, always after the ball has gone out. The web client is a separate Next.js app. A second server can join in over Redis.

```mermaid
flowchart LR
  subgraph web[Web client, Next.js on Vercel]
    page[Match page]
    store[Match store]
    socket[MatchSocket]
    worker[Service worker]
  end
  subgraph server[Node server, Azure Malaysia]
    rest[Fastify REST]
    hub[WebSocket hub]
    sim[Simulator]
    engine[Cricket engine]
    fans[Predictions and chat]
    ai[Commentary, Ask, highlights]
    alerts[Wicket alerts]
  end
  models[Groq, Gemini]
  push[Push service of the browser]
  db[(Supabase Postgres, Singapore)]
  redis[(Redis, for more than one server)]
  page -->|"/api"| rest
  socket <-->|"/ws"| hub
  socket --> store --> page
  sim --> engine
  sim -->|"1. store"| db
  sim -->|"2. publish"| hub
  sim -->|"3. after the ball"| fans
  sim -->|"3. after the ball"| ai
  sim -->|"3. after the ball"| alerts
  rest --> db
  rest --> fans
  rest --> ai
  fans --> hub
  ai --> hub
  ai <-->|"optional"| models
  alerts --> push --> worker
  hub -->|"old balls"| db
  hub <-.-> redis
```

## A ball, from bowler to fan

```mermaid
sequenceDiagram
  participant S as Simulator
  participant E as Engine
  participant D as Postgres
  participant H as Hub
  participant F as Every fan
  S->>E: next(state, rng)
  E-->>S: ball, new state
  S->>D: insert ball as last_seq + 1
  D-->>S: seq
  S->>H: publish(ball)
  H->>H: JSON.stringify once, keep in ring buffer
  H->>F: same string to every socket
```

The ball is stored before it is sent. That costs a few milliseconds and means no fan ever sees a ball that disappears on reload. If the insert fails it is retried once, then again on the next beat, always with the same ball.

### Where the time goes

Measured on the live site on Dec 26, with 100 fans connected.

| Step                                                     | Half of the balls | 95% of the balls |
| -------------------------------------------------------- | ----------------- | ---------------- |
| Work the ball out, store it, and hand it to every socket | 15 ms             | 46 ms            |
| Of that, storing it, from Malaysia to Singapore          | 10 ms             | 15 ms            |
| Of that, handing the same string to 100 sockets          | 2 ms              | 26 ms            |
| From Malaysia to a laptop in India                       | 69 ms             | 117 ms           |
| From Malaysia to GitHub's network                        | 92 ms             | 125 ms           |
| From the phone's socket to its screen                    | 1 ms              | 2 ms             |

Nearly all of it is distance. The database is in Singapore. Azure refused that region to this student account, so the server is in Malaysia, right next to it. That matters because every ball goes to the database first.

## Opening the page

The page asks for everything once: `GET /api/matches/:id/snapshot` has the match, the squads, every ball so far and the highlights. The website fetches it while it builds the HTML, so the first thing a fan sees already has the score, even before any script has run. The socket then opens with the last ball of the snapshot as its `since`, so a ball bowled in between is not lost.

The server puts a snapshot together and zips it at most once per ball, however many people open the page.

## Coming back after a drop

The client reconnects with the last `seq` it saw. The server must send everything after that, in order, while new balls keep being bowled.

```mermaid
sequenceDiagram
  participant F as Fan
  participant H as Hub
  participant D as Ring buffer or Postgres
  F->>H: /ws?matchId=demo&since=4120
  H->>H: 1. join the room, queue live balls for this fan
  H->>D: 2. read balls after 4120
  Note over H: ball 4127 is bowled now and goes in the queue
  D-->>H: 4121 to 4126
  H->>F: 4121 to 4126
  H->>F: 3. flush the queue, skipping anything already sent: 4127
  H->>F: replay_done
  H->>F: 4128 and on, live
```

Joining before reading is what closes the gap. Skipping any `seq` already sent is what stops repeats. `hub.race.test.ts` breaks if either is removed.

The page reconnects by itself after a random wait of a quarter to three quarters of a second, which doubles with every try that fails. It also does so when nothing has arrived for 6 seconds, because the server sends something at least every 2.5.

## Two servers, one match

One small server is enough for a contest, and one is what the live site runs. With `REDIS_URL` set, several servers show the same match, each to its own fans.

```mermaid
sequenceDiagram
  participant A as Server A
  participant D as Postgres
  participant B as Server B
  participant F as Fans of B
  A->>D: insert ball 4121, if the last one is 4120
  D-->>A: stored
  A->>B: ball 4121, over Redis
  B->>F: ball 4121
  Note over B: my next ball is due in 2.8 s
  A->>D: 2.5 s later: ball 4122
  A->>B: ball 4122, over Redis
  B->>F: ball 4122
  Note over B: due in 2.8 s again
  Note over A: crashes
  Note over B: 2.8 s of silence
  B->>D: insert ball 4123, if the last one is 4122
  D-->>B: stored
  B->>F: ball 4123
```

Every server can bowl, and the database decides which one does. An insert names the ball it has to follow, so of two servers only one can succeed. A server that hears a ball from another one sets its own clock to 0.3 seconds after the next one is due. While the other keeps bowling, that moment never comes. When it stops, the match goes on within 3 seconds.

**Why there is no lock.** The usual way is a leader who holds a lock in Redis for ten seconds and keeps renewing it. When the leader dies, everyone waits for the lock to run out, and the contest wants a ball at least every 3 seconds. Here nothing has to run out.

**Redis keeps nothing.** Balls, chat, results, viewer counts and the admin's buttons pass through it. If it is down, each server finds the balls it missed in Postgres, and the match goes on. Only a chat message then stays with the fans of the server it was sent to, until they open the page again.

**What each server still does alone** is count: messages per fan, sockets per address, calls to a model. A load balancer that sends an address to the same server every time covers the first two. For the third, divide the `*_RPM` and `*_RPD` settings by the number of servers.

`docker compose --profile two up --build` starts two servers behind nginx on port 8080. [docs/SCALING.md](docs/SCALING.md) has what was measured with them, and what happened when they were killed.

## Predicting an over

A ball lands every 2.5 seconds, so there is no time to choose between two overs. Each over opens for predictions one over early.

```mermaid
sequenceDiagram
  participant F as Fan
  participant P as Predictions
  participant D as Postgres
  participant S as Simulator
  S->>D: first ball of over 7 is stored
  Note over F,D: over 7 is closed, over 8 is open
  F->>P: over 8, 6-10
  P->>D: insert, only if over 8 has no ball yet
  D-->>F: 201, or 423 if it started a moment ago, or 409 for a second one
  S->>D: last ball of over 8 is stored
  P->>D: add up the over, give out 10, 3 or 0
  P->>F: over_result, then leaderboard
```

Which over is open is worked out from the last ball, by one function that the server and the page share. There is no lock to set, so there is none to forget. The insert checks the balls table itself, which covers a ball landing between the check and the write. A unique constraint covers two taps at once.

Scoring also reads from what is stored. If the server restarts in the middle of an over, the points are given out when it is back.

## A chat message

1. Five messages in ten seconds, counted per fan. Blocked ones count too. The sixth gets `429` and how long to wait.
2. The word filter. It undoes spacing, symbols and accents (`f.u.c.k`, `$h!t`) before it looks, and matches whole words, so Scunthorpe is safe.
3. A model judges the meaning, with 1.2 seconds to answer. If none does, the message goes through, because the filter has already passed it.
4. Only now is it stored and sent to everyone. A blocked message gets `422` and is never shown to anyone.

## A wicket alert

1. A fan presses the bell. The browser hands out an address at its maker's push service (Google, Apple, Mozilla), and the server stores it until the match ends. Whoever presses it during a chase gets the next match too.
2. A wicket ball goes out to everyone watching. Only then does one SQL statement pick the browsers that have not had an alert in the last minute, and mark them. So two wickets in a row, or two servers, cannot reach the same phone twice.
3. The notice is encrypted for that browser and sent, four at a time, so that a thousand phones do not take the server away from the match.
4. The service worker shows it, even with the page closed. A new alert takes the place of the last one.

An address that the push service calls gone is deleted. When the match ends, everyone on the list hears the result and comes off it.

The pair of keys that proves an alert is ours is worked out from `JWT_SECRET`, so there is no extra secret to set up, or to lose.

## Without a connection

A service worker keeps the last pages a fan opened and the files they need. It never keeps a score. The page itself saves the match it is showing, and when it opens without a connection it shows that one, with the time of its last ball and the word "Offline". An old score can never be taken for a live one. When the connection is back, the socket asks for everything since that ball.

## The AI

The model writes the words. It never gets to decide a number.

```mermaid
flowchart LR
  q[Question] --> known{Can code<br/>answer it?}
  known -->|yes| tools
  known -->|no| pick[Model picks lookups]
  pick --> tools[Lookups over<br/>the stored balls]
  tools --> word[Our template or the<br/>model words the answer]
  word --> check{Every number and<br/>name in the results?}
  check -->|yes| answer[Answer, with its working]
  check -->|no| refuse[I can only answer from<br/>this match's data]
```

**Ask.** Two calls, not a conversation. The first sees the question and a list of lookups, no scores. The second sees only what the lookups returned. Together they get ten seconds, because a free model can have a slow evening and a late answer is better than none. Most questions never get that far: code answers the common ones in a few milliseconds, and it only does so when it understands every word of the question.

**Commentary.** The free limits allow about one call for every three balls, so three balls go in one call. A six, a wicket, a milestone or the end of an over sends the batch at once. Each line is checked on its own, and a bad one is replaced by our own phrase. When the day's calls run low, only the big moments go to a model, and every other ball has our own phrase inside it. With nobody watching, no calls are made.

**Highlights.** Code picks the three facts of an innings. The model may only phrase them.

**Spending.** Groq goes first for people waiting (Ask, chat), Gemini goes first for commentary, and each stands in for the other. The server keeps its own count per minute and per day. Commentary may use 30% of Groq's calls and 70% of Gemini's: we have phrases of our own for a ball but none for a question, and Groq is the quicker one. Groq counts each model by itself, so there are three of them, asked in turn. A provider that says `429` is left alone for as long as it asks.

`grounding.ts` is the check, `tools.ts` the lookups, `llm.ts` the spending.

## The web client

One socket feeds one store, and each panel reads only its own part of it, so a new ball does not redraw the chat. The scorecard is added up from the balls with the same code the server uses, so the two cannot disagree.

The page wears the shirt of the team that is batting: its cloth, its badge, and the score sewn on. When the other side comes in, the page changes shirts. The cloth, the badges, the ground and the balls are drawn by the scripts in `scripts/`, not by a model and not by hand. On a phone the five parts of the page are tabs at the bottom, and on a laptop they sit side by side.

## Data model

| Table                       | Key constraint                                           | Why                                                                                                   |
| --------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `users`                     | unique `email`                                           | two signups at once cannot both win. Guests have an address ending in `.invalid`, and go after a week |
| `matches`                   | `last_seq` only goes up                                  | one counter per match id, never reset, even when a new match starts                                   |
| `balls`                     | primary key `(match_id, seq)`                            | no two balls share a number, and replay reads straight down the key                                   |
| `predictions`               | unique `(match_id, instance, innings, over_no, user_id)` | one prediction per fan per over                                                                       |
| `commentary`                | keyed to a ball, deleted with it                         | the line belongs to the delivery, and says who wrote it                                               |
| `chat_messages`             | newest first per match                                   | only messages that passed                                                                             |
| `moderation_log`, `ask_log` |                                                          | what was blocked or asked, and which layer decided                                                    |
| `push_subscriptions`        | unique `endpoint`                                        | a browser is on the list once, for one match                                                          |

The demo loops forever under one id. Each new match is an `instance`, so `seq` keeps rising while the scoreboard starts again.

## Protocol

REST errors are always `{ "error": "<code>", "message": "<text>" }`. The paths below are on the server. The website passes `/api` on to it, for anybody who only has that address, but its own pages do not take that detour.

| Method and path                     | Auth  | Answers                                                                                 |
| ----------------------------------- | ----- | --------------------------------------------------------------------------------------- |
| `GET /api/health`                   | none  | `200 { status }`                                                                        |
| `GET /api/health/deep`              | none  | `200`, or `503` if the database or simulator is down                                    |
| `POST /api/auth/signup`             | none  | `201 { token, user }`, `400`, `409`, `429`                                              |
| `POST /api/auth/login`              | none  | `200 { token, user }`, `400`, `401`, `429`                                              |
| `POST /api/auth/guest`              | none  | `201 { token, user }`, an account with a made-up name, `429`                            |
| `GET /api/matches`                  | none  | `200 { matches }`                                                                       |
| `GET /api/matches/:id/balls?since=` | none  | `200 { balls }`, `400`, `404`. Over 1000 balls it adds `nextSince`                      |
| `GET /api/matches/:id/snapshot`     | none  | `200 { match, squads, balls, highlights }`, all a page needs, `404`                     |
| `POST /api/matches/:id/simulate`    | admin | `200 { ok, state }`, `400`, `401`, `403`, `404`                                         |
| `POST /api/matches/:id/predictions` | fan   | `201 { prediction }`, `400`, `401`, `409 not_open` or `already_predicted`, `423 locked` |
| `GET /api/matches/:id/predictions`  | fan   | `200 { predictions }`, the fan's own                                                    |
| `GET /api/matches/:id/leaderboard`  | none  | `200 { leaderboard, instance }`                                                         |
| `POST /api/matches/:id/chat`        | fan   | `201 { message }`, `400`, `401`, `422`, `429` with `Retry-After`                        |
| `GET /api/matches/:id/chat`         | none  | `200 { messages }`, the last 30                                                         |
| `POST /api/matches/:id/ask`         | fan   | `200 { answer, refused, sources, asOf }`, `400`, `401`, `429`                           |
| `GET /api/matches/:id/highlights`   | none  | `200 { innings }`, three lines each                                                     |
| `GET /api/push/key`                 | none  | `200 { key }`, the public one                                                           |
| `POST /api/push/subscribe`          | none  | `201 { untilInstance }` once the first notice has arrived, `400`, `404`, `422`, `429`   |
| `DELETE /api/push/subscribe`        | none  | `200 { ok }`                                                                            |
| `GET /api/status`                   | none  | live numbers for the simulator, sockets and database                                    |

`/ws?matchId=<id>&since=<seq>`. Leave `since` out for live balls only.

| Message                    | Fields                                             | When                                |
| -------------------------- | -------------------------------------------------- | ----------------------------------- |
| `hello`                    | `matchId, serverTime, lastSeq, instance, protocol` | on connect                          |
| `ball`                     | the same object REST returns, with `seq`           | every delivery                      |
| `replay_done`              | `upToSeq, replayed`                                | missed balls are all sent           |
| `resync`                   | `instance, fromSeq`                                | `since` is older than anything kept |
| `commentary`               | `ballSeq, text, source`                            | when the line for a ball is ready   |
| `over_result`              | `instance, innings, over, runs, bucket`            | an over with predictions is scored  |
| `leaderboard`              | `instance, top`                                    | points changed                      |
| `chat`                     | `id, userId, name, text, createdAt`                | a message passed                    |
| `innings_summary`          | `instance, innings, highlights`                    | the highlights are ready            |
| `innings_end`, `match_end` | the score, or the result                           | as they happen                      |
| `status`                   | `viewers`                                          | every 5 s                           |
| `pong`                     | `t, serverTime`                                    | reply to `{ "type": "ping", "t" }`  |
| `closing`                  | `code, reason`                                     | just before the server closes       |

Only `ball` has a top-level `seq`. Close codes: `4000` bad parameters, `4004` unknown match, `4008` too slow to keep up, `4013` server restarting, so reconnect.

The code is also sent in the `closing` message, because some hosts do not pass close frames or pings on to the client. A client that hears `closing` should hang up itself. One that waits for the close event gets `1006` about 20 seconds later.

## Trade-offs

**Plain WebSocket, not Socket.IO.** Socket.IO adds its own protocol, so an ordinary WebSocket client could not connect.

**Store first, send second.** It costs a few milliseconds a ball. The other way round, a failed write would leave fans with a ball that is gone when they reload.

**One process.** The simulator, API and sockets share a thread, which keeps the path from ball to fan short and easy to follow. The cost is that anything slow on that thread delays the match. Password hashing did exactly that, so it was moved off it.

**A guarded insert, not a leader election.** Two servers overlap during a deploy. The insert says which `seq` it expects, so the second writer gets nothing back and follows the first. If the first one dies, the other's next ball simply succeeds.

**Memory first, then Postgres.** The last 600 balls live in a ring buffer, so a normal reconnect never touches the database. Anything older is read from Postgres in pages of 500.

**Old matches are deleted.** At 2.5 s a ball, that is about 34,000 rows a day. The newest 50 instances are kept, a little over eight hours of play.

**Supabase, not Neon.** Neon's free plan allows 400 hours of compute a month, and a match that never stops needs 744. Supabase's docs list no hourly cap on its free database. It is used as plain Postgres: its web API sees nothing, because every table has row level security and no policies.

**Two model providers, one adapter.** Both speak the same chat format, so switching is a different address and key. The cost is leaving out features only one of them has.

**The word filter has the last word when no model answers.** A model gets 1.2 seconds to judge a message. If none does, the message goes through, because the filter has passed it already. Holding it back would silence the chat every time a free limit runs out.

**A service worker of 90 lines, not a library.** It has to do three things: keep pages, keep files and show alerts. All three fit in `public/sw.js`, where they can be read.

**Score first, words later.** Commentary arrives a moment after its ball, in a line kept free for it. The other way round, one slow model would hold up a hundred phones.

**A token in the response, not a cookie.** The contract asks for Bearer tokens. The role inside the token is only a hint for the client: admin routes check the database.
