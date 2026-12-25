# Walkthrough notes

What broke, why, and how it was fixed. Newest last. Entries 11 to 13 are about drawn players that are no longer in the app. Entry 15 says why. Their code is in the history before Dec 23.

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

### 15. Two days of drawing players, thrown away (Dec 23)

- **Symptom.** The match page drew every ball as an animation, with players, a crowd and replays. It worked. It was also the wrong product.
- **Cause.** The first design looked like any dashboard, and the answer to that was more spectacle. Nobody checked it against the brief, which asks for a score, a feed, predictions, chat and answers. Anyone who wants to watch cricket has the video.
- **Fix.** All of it was removed, about 4,000 lines, before predictions, chat and AI were built. The look now comes from type and one picture of a ground.
- **Lesson.** Four features worth 43 points were not started while the drawing got better.

### 16. The fact checker would have refused true answers (Dec 23)

- **Symptom.** "Menon hit two sixes" failed the check, although it was true.
- **Cause.** The checker reads numbers written as words. It took "sixes" for the number 6, which was not in the data.
- **Fix.** "Sixes", "a six", "for four" and the like are shots, not amounts, and no longer count. "Two" still has to be in the data. "One" is ignored, because it is nearly always a pronoun.
- **Where.** `SHOTS` in `apps/server/src/ai/grounding.ts`, tested in `grounding.test.ts`.

### 17. One number brought 50 KB with it (Dec 23)

- **Symptom.** The match page grew to 205 KB of JavaScript when chat was added.
- **Cause.** The message box needs the longest allowed length, 280. That constant sat in the file with the Zod schemas, so importing it pulled the whole validation library into the browser.
- **Fix.** The constant moved to a file with no imports. The page is 174 KB.
- **Where.** `MAX_CHAT_LENGTH` in `packages/shared/src/types.ts`.

### 18. The page jumped as it loaded (Dec 23)

- **Symptom.** A layout shift of 0.065 on a slow phone, and rows that grew a moment after they appeared.
- **Cause.** The grey placeholder for the batters was 8 px shorter than what replaced it. And commentary arrives after its ball, so each row was laid out for one line and then got two.
- **Fix.** The placeholder has the right height, and every row keeps a free line for its commentary. What still moves is the feed itself when a ball comes in on top.
- **Where.** `NowCard.tsx` and `Commentary()` in `Feed.tsx`.

### 19. The first chat message would have crashed the page (Dec 23)

- **Symptom.** Found from a photo of the finished page: on a phone, chat opened in the middle of the conversation. Reading that code showed something worse. With no messages at all, the page would have crashed.
- **Cause.** Both come from the line that scrolls to the newest message. A hidden tab has no height, so scrolling it does nothing. And before the first message there is no list to scroll. The laptop's database always had messages, so nobody saw it. The live one starts empty.
- **Fix.** The list scrolls to the end whenever its size changes, which includes the moment it is shown. With no list there is nothing to do.
- **Where.** `Messages()` in `apps/web/components/chat/ChatPanel.tsx`.

### 20. Every page was wider than a tablet (Dec 23)

- **Symptom.** Between 640 and 1308 px wide, every page scrolled sideways. At 768 px it was 540 px too wide. Phones and big laptops were fine, so it did not show in the first photos.
- **Cause.** The picture behind the top of the page had a 16:9 shape and a minimum height of 736 px. When the minimum height wins, the browser keeps the shape by making the picture wider: 736 x 16 / 9 is 1308.
- **Fix.** It now has a height, the larger of the two, and no fixed shape. Seven pages were then measured at ten screen sizes, and none is too wide.
- **Where.** `.ground` in `apps/web/app/globals.css`.

### 21. The newest shot was drawn with a hole in it (Dec 25)

- **Symptom.** Found in the share picture: the last scoring shot was a broken line. The match page had the same fault.
- **Cause.** The line drew itself with one dash as long as the line. It also keeps the same thickness at every screen size (`non-scaling-stroke`), and with that on, the browser measures dashes in screen pixels, so the dash came out too short.
- **Fix.** The line grows from the bat with a scale instead, which has no lengths to get wrong. Measured frame by frame: 0 to 175 px in about half a second.
- **Where.** `.shot[data-new]` in `apps/web/app/globals.css`, `Shots.tsx`.

### 22. Settings nobody could read (Dec 25)

- **Symptom.** The help text in the settings drawer was pale green on white.
- **Cause.** Anything on the grass swaps its colours for light ones. The menu button is on the grass, so the drawer it opens took the light colours along to a white panel.
- **Fix.** The drawer sets the normal colours again.
- **Where.** `:root, .drawer` in `apps/web/app/globals.css`.

## Where the answers live

| Question                                               | Open this                                                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| How does a reconnecting fan get missed balls?          | `join()` in `apps/server/src/realtime/hub.ts`                                                           |
| What breaks first at 100,000 fans?                     | `docs/SCALING.md`                                                                                       |
| How does the simulator keep time and survive failures? | `beat()`, `tick()` and `persist()` in `apps/server/src/sim/runner.ts`                                   |
| How is the score kept correct?                         | `apply()` in `apps/server/src/sim/engine.ts`, `packages/shared/src/cricket.ts`                          |
| Where are roles enforced?                              | `apps/server/src/auth/guard.ts`                                                                         |
| How does the client come back after a drop?            | `MatchSocket` in `apps/web/lib/ws.ts`                                                                   |
| How do you stop the AI from inventing stats?           | `isGrounded()` in `apps/server/src/ai/grounding.ts`, then `Asker` in `ask.ts`                           |
| When does an over lock, and what if two taps race?     | `openOver()` in `packages/shared/src/predictions.ts`, `addPrediction()` in `apps/server/src/db/fans.ts` |
| What happens to a chat message?                        | `post()` and `judge()` in `apps/server/src/chat/service.ts`                                             |
| What if a model is slow, broken or out of calls?       | `Provider` in `apps/server/src/ai/llm.ts`, `Commentator` in `commentary.ts`                             |
