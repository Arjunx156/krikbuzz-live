# Architecture

One Node process does the live work: it bowls the match, stores every ball in Postgres, and sends it to every fan over a plain WebSocket. The web client is a separate Next.js app that draws the match from those balls. This page covers what exists today. Predictions, chat and AI are added here as they land.

```mermaid
flowchart LR
  subgraph web[Web client, Next.js]
    socket[MatchSocket]
    store[Match store]
    stage[Stage: draws each ball]
  end
  subgraph server[Node server, Render Singapore]
    rest[Fastify REST]
    hub[WebSocket hub]
    sim[Simulator]
    engine[Cricket engine]
  end
  db[(Supabase Postgres, Singapore)]
  socket -->|"/api"| rest
  socket <-->|"/ws"| hub
  socket --> store --> stage
  sim --> engine
  sim -->|"1. store"| db
  sim -->|"2. publish"| hub
  rest --> db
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

## Drawing a ball

The client gets data, not video. `plan(ball)` turns one ball into a storyboard: where it pitches, which stroke is played, where the ball goes and what the umpire signals. Every frame is then a function of that plan and the time since the ball left the hand. That is why a replay is exact: it is the same call with the clock wound back.

Two canvases sit behind and in front of the score, which stays ordinary text so that it can be read aloud, selected and found. React decides what to play and never runs per frame. The score loads first and the drawing code right after it, so on a slow phone the number is never the thing you wait for.

If a fan asks for less motion, or stops the animation in the menu, each ball becomes one still picture.

## Data model

| Table                                                              | Key constraint                                           | Why                                                                 |
| ------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------- |
| `users`                                                            | unique `email`                                           | two signups at once cannot both win                                 |
| `matches`                                                          | `last_seq` only goes up                                  | one counter per match id, never reset, even when a new match starts |
| `balls`                                                            | primary key `(match_id, seq)`                            | no two balls share a number, and replay reads straight down the key |
| `predictions`                                                      | unique `(match_id, instance, innings, over_no, user_id)` | one call per fan per over                                           |
| `commentary`                                                       | keyed to a ball, deleted with it                         | the line belongs to the delivery                                    |
| `chat_messages`, `moderation_log`, `ask_log`, `push_subscriptions` |                                                          | used by features still to come                                      |

The demo loops forever under one id. Each new match is an `instance`, so `seq` keeps rising while the scoreboard starts again.

## Protocol

REST errors are always `{ "error": "<code>", "message": "<text>" }`.

| Method and path                     | Auth  | Answers                                                            |
| ----------------------------------- | ----- | ------------------------------------------------------------------ |
| `GET /api/health`                   | none  | `200 { status }`                                                   |
| `GET /api/health/deep`              | none  | `200`, or `503` if the database or simulator is down               |
| `POST /api/auth/signup`             | none  | `201 { token, user }`, `400`, `409`, `429`                         |
| `POST /api/auth/login`              | none  | `200 { token, user }`, `400`, `401`, `429`                         |
| `GET /api/matches`                  | none  | `200 { matches }`                                                  |
| `GET /api/matches/:id/balls?since=` | none  | `200 { balls }`, `400`, `404`. Over 1000 balls it adds `nextSince` |
| `POST /api/matches/:id/simulate`    | admin | `200 { ok, state }`, `400`, `401`, `403`, `404`                    |
| `GET /api/status`                   | none  | live numbers for the simulator, sockets and database               |

`/ws?matchId=<id>&since=<seq>`. Leave `since` out for live balls only.

| Message                    | Fields                                             | When                                |
| -------------------------- | -------------------------------------------------- | ----------------------------------- |
| `hello`                    | `matchId, serverTime, lastSeq, instance, protocol` | on connect                          |
| `ball`                     | the same object REST returns, with `seq`           | every delivery                      |
| `replay_done`              | `upToSeq, replayed`                                | missed balls are all sent           |
| `resync`                   | `instance, fromSeq`                                | `since` is older than anything kept |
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

**Drawn by code, not images or a game engine.** The players, ground and crowd are canvas drawing written for this project, with no picture files to download. It is more code to maintain, and in return any ball can be shown from its data alone.

**A token in the response, not a cookie.** The contract asks for Bearer tokens. The role inside the token is only a hint for the client: admin routes check the database.
