# Architecture

One Node process does the live work: it bowls the match, stores every ball in Postgres, and sends it to every fan over a plain WebSocket. Predictions, chat and AI run in the same process, always after the ball has gone out. The web client is a separate Next.js app.

```mermaid
flowchart LR
  subgraph web[Web client, Next.js]
    socket[MatchSocket]
    store[Match store]
    page[Match page]
  end
  subgraph server[Node server, Render Singapore]
    rest[Fastify REST]
    hub[WebSocket hub]
    sim[Simulator]
    engine[Cricket engine]
    fans[Predictions and chat]
    ai[Commentary, Ask, highlights]
  end
  models[Groq, Gemini]
  db[(Supabase Postgres, Singapore)]
  socket -->|"/api"| rest
  socket <-->|"/ws"| hub
  socket --> store --> page
  sim --> engine
  sim -->|"1. store"| db
  sim -->|"2. publish"| hub
  rest --> db
  rest --> fans
  rest --> ai
  sim -->|"3. after the ball"| fans
  sim -->|"3. after the ball"| ai
  fans --> hub
  ai --> hub
  ai <-->|"optional"| models
  hub -->|"old balls"| db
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

## Calling an over

A ball lands every 2.5 seconds, so there is no time to choose between two overs. Each over opens for calls one over early.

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
  D-->>F: 201, or 423 if it started a moment ago, or 409 for a second call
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

**Ask.** Two calls, not a conversation. The first sees the question and a list of lookups, no scores. The second sees only what the lookups returned. Most questions never get that far: code answers the common ones in a few milliseconds, and it only does so when it understands every word of the question.

**Commentary.** The free limits allow about one call for every three balls, so three balls go in one call. A four, a six, a wicket or the end of an over sends the batch at once. Each line is checked on its own, and a bad one is replaced by our own phrase. With nobody watching, no calls are made.

**Highlights.** Code picks the three facts of an innings. The model may only phrase them.

**Spending.** Groq goes first for people waiting (Ask, chat), Gemini goes first for commentary, and each stands in for the other. The server keeps its own count per minute and per day. Commentary may use 70% of it. A provider that says `429` is left alone for as long as it asks.

`grounding.ts` is the check, `tools.ts` the lookups, `llm.ts` the spending.

## The web client

One socket feeds one store, and each panel reads only its own part of it, so a new ball does not redraw the chat. The scorecard is added up from the balls with the same code the server uses, so the two cannot disagree.

The page takes the colours of the team that is batting. On a phone the five parts of the page are tabs at the bottom, and on a laptop they sit side by side. The first score is in the HTML, so it shows before any script has run.

## Data model

| Table                       | Key constraint                                           | Why                                                                 |
| --------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------- |
| `users`                     | unique `email`                                           | two signups at once cannot both win                                 |
| `matches`                   | `last_seq` only goes up                                  | one counter per match id, never reset, even when a new match starts |
| `balls`                     | primary key `(match_id, seq)`                            | no two balls share a number, and replay reads straight down the key |
| `predictions`               | unique `(match_id, instance, innings, over_no, user_id)` | one call per fan per over                                           |
| `commentary`                | keyed to a ball, deleted with it                         | the line belongs to the delivery, and says who wrote it             |
| `chat_messages`             | newest first per match                                   | only messages that passed                                           |
| `moderation_log`, `ask_log` |                                                          | what was blocked or asked, and which layer decided                  |
| `push_subscriptions`        |                                                          | for a feature still to come                                         |

The demo loops forever under one id. Each new match is an `instance`, so `seq` keeps rising while the scoreboard starts again.

## Protocol

REST errors are always `{ "error": "<code>", "message": "<text>" }`.

| Method and path                     | Auth  | Answers                                                                                 |
| ----------------------------------- | ----- | --------------------------------------------------------------------------------------- |
| `GET /api/health`                   | none  | `200 { status }`                                                                        |
| `GET /api/health/deep`              | none  | `200`, or `503` if the database or simulator is down                                    |
| `POST /api/auth/signup`             | none  | `201 { token, user }`, `400`, `409`, `429`                                              |
| `POST /api/auth/login`              | none  | `200 { token, user }`, `400`, `401`, `429`                                              |
| `GET /api/matches`                  | none  | `200 { matches }`                                                                       |
| `GET /api/matches/:id/balls?since=` | none  | `200 { balls }`, `400`, `404`. Over 1000 balls it adds `nextSince`                      |
| `POST /api/matches/:id/simulate`    | admin | `200 { ok, state }`, `400`, `401`, `403`, `404`                                         |
| `POST /api/matches/:id/predictions` | fan   | `201 { prediction }`, `400`, `401`, `409 not_open` or `already_predicted`, `423 locked` |
| `GET /api/matches/:id/predictions`  | fan   | `200 { predictions }`, the fan's own                                                    |
| `GET /api/matches/:id/leaderboard`  | none  | `200 { leaderboard, instance }`                                                         |
| `POST /api/matches/:id/chat`        | fan   | `201 { message }`, `400`, `401`, `422`, `429` with `Retry-After`                        |
| `GET /api/matches/:id/chat`         | none  | `200 { messages }`, the last 30                                                         |
| `POST /api/matches/:id/ask`         | fan   | `200 { answer, refused, sources, asOf }`, `400`, `401`, `429`                           |
| `GET /api/matches/:id/highlights`   | none  | `200 { innings }`, three lines each                                                     |
| `GET /api/status`                   | none  | live numbers for the simulator, sockets and database                                    |

`/ws?matchId=<id>&since=<seq>`. Leave `since` out for live balls only.

| Message                    | Fields                                             | When                                |
| -------------------------- | -------------------------------------------------- | ----------------------------------- |
| `hello`                    | `matchId, serverTime, lastSeq, instance, protocol` | on connect                          |
| `ball`                     | the same object REST returns, with `seq`           | every delivery                      |
| `replay_done`              | `upToSeq, replayed`                                | missed balls are all sent           |
| `resync`                   | `instance, fromSeq`                                | `since` is older than anything kept |
| `commentary`               | `ballSeq, text, source`                            | when the line for a ball is ready   |
| `over_result`              | `instance, innings, over, runs, bucket`            | an over with calls is scored        |
| `leaderboard`              | `instance, top`                                    | points changed                      |
| `chat`                     | `id, userId, name, text, createdAt`                | a message passed                    |
| `innings_summary`          | `instance, innings, highlights`                    | the highlights are ready            |
| `innings_end`, `match_end` | the score, or the result                           | as they happen                      |
| `status`                   | `viewers`                                          | every 5 s                           |
| `pong`                     | `t, serverTime`                                    | reply to `{ "type": "ping", "t" }`  |
| `closing`                  | `code, reason`                                     | just before the server closes       |

Only `ball` has a top-level `seq`. Close codes: `4000` bad parameters, `4004` unknown match, `4008` too slow to keep up, `4013` server restarting, so reconnect.

The code is also sent in the `closing` message, because Render's proxy does not pass close frames or pings on to the client. A client that hears `closing` should hang up itself. One that waits for the close event gets `1006` about 20 seconds later.

## Trade-offs

**Plain WebSocket, not Socket.IO.** Socket.IO adds its own protocol, so an ordinary WebSocket client could not connect.

**One process.** The simulator, API and sockets share a thread, which keeps the path from ball to fan short and easy to follow. The cost is that anything slow on that thread delays the match. Password hashing did exactly that, so it was moved off it.

**A guarded insert, not a leader election.** Two servers overlap during a deploy. The insert says which `seq` it expects, so the second writer gets nothing back and follows the first. If the first one dies, the other's next ball simply succeeds.

**Memory first, then Postgres.** The last 600 balls live in a ring buffer, so a normal reconnect never touches the database. Anything older is read from Postgres in pages of 500.

**Old matches are deleted.** At 2.5 s a ball, that is about 34,000 rows a day. The newest 50 instances are kept, a little over eight hours of play.

**Supabase, not Neon.** Neon's free plan allows 400 hours of compute a month, and a match that never stops needs 744. Supabase's docs list no hourly cap on its free database. It is used as plain Postgres: its web API sees nothing, because every table has row level security and no policies.

**Two model providers, one adapter.** Both speak the same chat format, so switching is a different address and key. The cost is leaving out features only one of them has.

**Score first, words later.** Commentary arrives a moment after its ball, in a line kept free for it. The other way round, one slow model would hold up a hundred phones.

**A token in the response, not a cookie.** The contract asks for Bearer tokens. The role inside the token is only a hint for the client: admin routes check the database.
