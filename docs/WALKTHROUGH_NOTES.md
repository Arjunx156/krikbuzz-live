# Walkthrough notes

What broke, why, and how it was fixed. Newest last.

## Bugs and fixes

### 1. The race test passed on a broken hub (Dec 21, `ad2d115`)

- **Symptom.** To check the replay tests, the hub was broken on purpose: clients joined the room after reading history instead of before. Almost every test still passed.
- **Cause.** The replay loop kept re-reading history until a read came back empty. That extra read happened to cover the gap, so the ordering bug was hidden and every reconnect paid for one more database query.
- **Fix.** Stop at the first short page. Joining first is now the thing that prevents a gap, and three tests fail if it is moved. A second deliberate break (no de-duplication) also slipped through, so there is now a test where the same ball is in both the queue and the history read.
- **Where.** `join()` in `apps/server/src/realtime/hub.ts`, `apps/server/test/hub.race.test.ts`.

### 2. Two servers would have bowled the same match (Dec 21, `1515f21`)

- **Symptom.** Found by thinking about deploys, before it happened. Render starts the new server before it stops the old one, so for a while two simulators write to one match.
- **Cause.** `last_seq + 1` alone keeps seq unique, but each server would add balls that do not follow from the other's score.
- **Fix.** The insert carries the seq it expects: `where id = $1 and last_seq = $2`. Whoever is second writes nothing, reads the ball that won, and carries on from it. The same clause covers a write that was stored but whose reply was lost, so a retry cannot store a ball twice.
- **Where.** `INSERT_BALL` in `apps/server/src/db/queries.ts`, `catchUp()` in `apps/server/src/sim/runner.ts`, and the two-server test in `apps/server/test/runner.test.ts`.

### 3. Ten logins stopped the match for 9.8 seconds (Dec 21, `99df974`)

- **Symptom.** In a container limited to the free plan's 0.1 CPU, ten logins at once left a 9.8 s hole between balls. One login also returned a 500. The load test still said "pass".
- **Cause.** Two separate problems. `bcryptjs` hashes in JavaScript on the main thread, the same one that bowls and broadcasts. And the load test timed each ball from when it was sent, so it could not see that a ball was bowled late.
- **Fix.** Native `bcrypt`, which hashes on a background thread: down to 3.2 s. Then one hash at a time, because four in parallel used up the CPU allowance: 2.6 to 3.2 s over three runs. The load test now fails if two balls are more than 3 s apart.
- **Still open.** That burst sits right at the contest's 3 s limit. Measure it on the live host. If it is still close there, lower `SIM_BALL_MS` to 2200.
- **Where.** `apps/server/src/auth/password.ts`, `scripts/load-test.ts`.

### 4. The load test reported a negative latency (Dec 21, `4c10fb6`)

- **Symptom.** p95 of -102 ms on a busy server.
- **Cause.** The clock offset came from the median of three pings sent while 100 clients were connecting. Slow pings measure load, not clocks.
- **Fix.** Ping through the whole run and trust only the fastest round trip. The report now prints the possible clock error next to the latency.
- **Where.** `clock` in `scripts/load-test.ts`.

### 5. Changing a player's name would have corrupted the live match (Dec 21, `f8a2bee`)

- **Symptom.** One invented player turned out to share a real person's name. Renaming them meant stored balls no longer matched the squad.
- **Cause.** A restart rebuilds the match by replaying stored balls through the engine. With a different squad it would have put the wrong batters in without noticing.
- **Fix.** Replay checks batter, partner and score on every ball. If one does not fit, the server logs it and starts a new match. seq carries on.
- **Where.** `replay()` in `apps/server/src/sim/engine.ts`, `load()` in `apps/server/src/sim/runner.ts`.

### 6. The first Linux build failed (Dec 21, `99df974`)

- **Symptom.** The deploy rehearsal in Docker stopped at `pnpm install`.
- **Cause.** pnpm refuses to install a package with an install script until someone has approved or declined it.
- **Fix.** `bcrypt` is declined in `pnpm-workspace.yaml` because it ships prebuilt binaries.

### 7. Supabase would have refused the connection, and published the users table (Dec 21)

- **Symptom.** Found by testing against Supabase's Singapore pooler before creating a project. A normal connection string fails with `SELF_SIGNED_CERT_IN_CHAIN`.
- **Cause.** Supabase signs its database certificates with its own authority, which Node does not trust. Separately, Supabase serves every table in the `public` schema over a web API unless told not to.
- **Fix.** The server carries Supabase's public root certificate and checks against it. Turning verification off is the common answer, but it lets anyone in between read the traffic. For the tables, row level security is on everywhere with no policies, so an outside role sees nothing even with full grants.
- **Why Supabase at all.** Neon's free plan gives 400 compute hours a month and a match that never stops needs 744.
- **Where.** `apps/server/src/db/pool.ts`, `apps/server/src/db/supabaseCa.ts`, `apps/server/test/db.test.ts`.

### 8. A ball took 9.7 seconds to arrive (Dec 21)

- **Symptom.** The first load test on the live link failed. Nothing was lost, but the p95 was 435 ms and one ball reached one client 9.7 s late.
- **Cause.** The laptop's connection, not the server. A plain ping lost 1 packet in 40. TCP delivers in order, so when a packet is lost, everything behind it waits for the resend, and each failed resend waits longer than the last.
- **How we know.** The first run did not record enough to say, so this rests on three checks made after it. The server's own numbers showed under 5 ms to send to everyone. The same test from GitHub's network passed with a slowest delivery of 163 ms. And the load test now records the first client to get each ball: in the next laptop run that was never later than 147 ms, and only 1 client in 100 saw a late ball. A slow server would be late for everyone.
- **Fix.** Nothing to fix on the server. For the web client: if no ball arrives for two beats, reconnect instead of waiting for a stalled connection. The replay fills in what was missed.
- **Where.** `firstArrival` in `scripts/load-test.ts`.

### 9. The host was hiding our goodbyes (Dec 21)

- **Symptom.** Asking the live server for a match that does not exist gave close code 1006 after 20 s. It should be 4004 at once, and on a laptop it is.
- **Cause.** Render's proxy. The raw bytes showed the close frame never arriving, and in 110 s not one of the server's pings did either. The proxy handles those itself and passes on only ordinary messages. When the client is the one to close, it takes 106 ms.
- **Fix.** The server says why it is closing in an ordinary `closing` message just before it closes, and the client hangs up. Measured live: the reason arrives in about 120 ms and the connection is gone in under 300 ms.
- **Why the tests missed it.** They talk to the server directly, with no proxy in between.
- **Where.** `closeWith()` in `apps/server/src/realtime/protocol.ts`.

### 10. A deploy freezes every fan for about 12 seconds (Dec 21, open)

- **Symptom.** Found by watching real deploys as a fan. No ball is lost or repeated and the match itself never pauses, but the fan sees nothing for 12 to 13 s, then reconnects and gets the missed balls at once.
- **Two fixes that did not help.** Cutting every connection one second into the shutdown (12.9 s), and the `closing` message from the entry above (12.3 s). Both work when tested without the proxy.
- **Best explanation so far.** Once the new server is live, Render passes on nothing more from the old one, but keeps the fan's connection open for about 10 s. Nothing the old server sends can help then.
- **Next.** The web client treats 6 s of silence as a lost connection and reconnects (`390bfc7`). The server sends something at least every 2.5 s, so silence always means trouble. This also covers the stalled connection in entry 8. It still has to be proved against a real deploy, so do not deploy while it is being judged.

### 11. The poster turned into an empty ground (Dec 22, `43da6d4`)

- **Symptom.** Opening a match slides the home poster into the match page. The new page arrived with no players and no live score, and both popped in after the slide.
- **Cause.** React holds normal effects back until a view transition has finished. The drawing and the socket were both started from effects, so they started late.
- **Fix.** Start both in layout effects, which run before the browser takes the picture of the new page.
- **Where.** `Play.tsx` and `apps/web/lib/match.tsx`.

### 12. The player on the login page kept growing (Dec 23, `b80ef50`)

- **Symptom.** On phones the login page got taller by itself, forever.
- **Cause.** A loop. A canvas has a natural size, which is the size it was last drawn at. The page row stretched to that size, and the code then redrew the canvas to fit the row. On phones it draws two dots for every pixel of layout, so each round came out bigger than the last.
- **Fix.** The canvas sits inside a plain box and is taken out of the layout. The box sets the size and the canvas only follows.
- **Where.** `Ticket.tsx`, and `.ticket-player` in `globals.css`.

### 13. The score waited for the drawing code (Dec 23, `7e761cf`)

- **Symptom.** Better players made the match page heavier: 192 KB of JavaScript, up from 178.6 KB, all of it loaded before the score came alive.
- **Cause.** The words and the drawing were one component, so they loaded together.
- **Fix.** They are now two. The words load first and the drawing right after. The home page loads the drawing ahead of time, so a match opened from there still has its players in the first picture. The page is back to 178.3 KB.
- **Where.** `Stage.tsx`, `Play.tsx` and `LazyPlay.tsx`.

### 14. A lost chase still said "PAN need 4 off 0" (Dec 23, `2a570d9`)

- **Symptom.** Seen while watching a recording. The match was over and the panel was still asking for runs.
- **Cause.** The panel did the subtraction and never asked whether the innings had ended. It only shows for 2.5 s, until the next match starts, so nobody had caught it live.
- **Fix.** `closing()` gives the words for a finished innings: what the other side needs, or who won. It uses the same `inningsIsOver()` and `describeResult()` as the server.
- **Where.** `apps/web/lib/feed.ts`, tested in `apps/web/test/feed.test.ts`.

## Where the answers live

| Question                                               | Open this                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------- |
| How does a reconnecting fan get missed balls?          | `join()` in `apps/server/src/realtime/hub.ts`                                   |
| What breaks first at 100,000 fans?                     | `docs/SCALING.md`                                                               |
| How does the simulator keep time and survive failures? | `beat()`, `tick()` and `persist()` in `apps/server/src/sim/runner.ts`           |
| How is the score kept correct?                         | `apply()` in `apps/server/src/sim/engine.ts`, `packages/shared/src/cricket.ts`  |
| Where are roles enforced?                              | `apps/server/src/auth/guard.ts`                                                 |
| How does the client come back after a drop?            | `MatchSocket` in `apps/web/lib/ws.ts`                                           |
| How does a ball become a picture?                      | `plan()` in `apps/web/lib/stage/delivery.ts`, then `StagePlayer` in `player.ts` |
