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
- **On the live server.** Measured on Dec 25 with ten logins at the same instant: the longest gap between two balls was 2.6 s, and the last of the ten was in after 5 s.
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

### 10. A deploy froze every fan for about 12 seconds (Dec 21, `390bfc7`)

- **Symptom.** Found by watching real deploys as a fan. No ball is lost or repeated and the match itself never pauses, but the fan sees nothing for 12 to 13 s, then reconnects and gets the missed balls at once.
- **Two fixes that did not help.** Cutting every connection one second into the shutdown (12.9 s), and the `closing` message from the entry above (12.3 s). Both work when tested without the proxy.
- **Best explanation so far.** Once the new server is live, Render passes on nothing more from the old one, but keeps the fan's connection open for about 10 s. Nothing the old server sends can help then.
- **Fix.** The web client treats 6 s of silence as a lost connection and reconnects. The server sends something at least every 2.5 s, so silence always means trouble. This also covers the stalled connection in entry 8.
- **Proof.** On Dec 25 a page was left open during a real deploy. It went 7.6 s without a ball, said "Reconnecting", then "Catching up", and had every ball it missed. Any deploy is still a pause for the people watching, so there are none while it is being judged.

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

### 23. One wrong import kept the server from starting (Dec 25, `901e127`)

- **Symptom.** Wicket alerts passed all their tests. The real server crashed as it started.
- **Cause.** `import webPush from 'web-push'`. Version 4 of the library only has its functions to import, not one thing that holds them all. The tests put a stand-in in its place, and the stand-in did have that.
- **Fix.** Import the functions by name. The tests now keep the real library and replace only the one function that sends something over the internet.
- **Lesson.** After adding a library, start the built server once. Tests that replace it cannot tell.
- **Where.** `apps/server/src/push/alerts.ts`, the top of `apps/server/test/alerts.test.ts`.

### 24. Questions to a model failed before they left (Dec 25, `0d0858b`)

- **Symptom.** Some Ask questions were refused although a model could answer them. The status page counted failures, with nothing to say why.
- **Cause.** With two providers, the first gets part of the time. That came to 2912.4 ms, and Node throws on a timeout that is not a whole number.
- **Fix.** `Math.round`. It took a minute to find once the server kept the reason of the last failure, which it now always does.
- **Where.** `complete()` and `lastProblem` in `apps/server/src/ai/llm.ts`.

### 25. The quiz caught a model looking at the wrong innings (Dec 25, `f4a9057`)

- **Symptom.** Asked about "this innings" during the second one, a model looked up the first. The answer was grounded, well worded and wrong.
- **Cause.** The checker can only say that a number is in the data that was looked up. It cannot say that the right thing was looked up.
- **Fix.** The model is told which innings is on and who is batting. That is not a score, so it gives it nothing to make up.
- **How it was found.** `pnpm eval:live` asks the live server 37 questions and works out the right answers itself, from the balls. Before that, every test of ours had marked our own homework.
- **Where.** `scripts/eval-ask.ts`, `apps/server/src/ai/ask.ts`.

### 26. A new guest's prediction vanished (Dec 25, `ec5b818`)

- **Symptom.** The very first test in a real browser failed. A new guest predicted an over, saw "Your prediction is in", and then saw it gone.
- **Cause.** Two requests crossed. Becoming a guest makes the page ask for that fan's predictions. The empty list was read before the prediction was stored, arrived after it, and wiped it from the screen. It was safe in the database all along.
- **Fix.** A prediction newer than everything in the list stays.
- **Where.** `setMine` in `apps/web/lib/store.ts`, `apps/web/e2e/play.spec.ts`.

### 27. A deploy with new squads could stop the match (Dec 25, `65b0f8d`)

- **Symptom.** Found on paper, while teaching one server to follow another. After such a deploy, every beat of the new server would have failed, with no way out.
- **Cause.** The new server has to take in a ball that the old one bowled, for a player it has never heard of. Loading a match could deal with that (entry 5). Catching up with one could not.
- **Fix.** Both now go through the same function. A match that cannot be continued ends, and the next beat starts a new one.
- **Where.** `replayAll()` in `apps/server/src/sim/runner.ts`.

### 28. Every ball late for a minute, and no number showed it (Dec 25, `e4fceab`)

- **Symptom.** During a deploy, fans still on the old server got each ball up to 2.5 s late. The delivery times looked perfect.
- **Cause.** Two mistakes that covered for each other. A new server bowled at once and won every race from then on, so the old one only learned about a ball when its own was turned down. And `sentAt` was stamped by the server that passed a ball on, not by the one that bowled it.
- **Fix.** A new server waits until 0.3 s after the next ball is due, and bowls only if nobody else has. `sentAt` is the moment a ball was bowled, whoever passes it on. In the first deploy with this, the longest wait between two balls was 2.8 s.
- **Where.** `dueAfterOthers()` in `apps/server/src/sim/runner.ts`.

### 29. The reconnect test failed, and it was the test (Dec 25, `8066e4e`)

- **Symptom.** Once in many runs: "ball 25020 arrived twice". Repeats are the one thing this app must not have.
- **Cause.** The test sits between the page and the server, cuts the line and counts balls. It also counted one that reached it just after the cut. The page never got that ball, so it asked for it again, and was right to.
- **Fix.** Count only what the page gets. 20 of 20 runs passed after that.
- **Where.** `apps/web/e2e/watch.spec.ts`.

### 30. The first screen was cut off on real phones (Dec 25, `f78ab7a`)

- **Symptom.** The over being bowled was below the edge of the screen on most phones, though it fitted in every test photo.
- **Cause.** The photos were 390 by 844, which is the size of the phone. The browser's own bars take about a fifth of that.
- **Fix.** On a short screen the run rate moves up beside the score. Measured at five real page sizes, down to 360 by 640.
- **Where.** `.first-screen` in `apps/web/app/globals.css`.

### 31. Words on the bright part of a shirt (Dec 25, `e2a1db4`)

- **Symptom.** "Log in" was white on yellow, on tablets, but only when the Panthers were batting.
- **Cause.** The print of a shirt is as bright as the words on it, and where it falls depends on the team and the width of the screen.
- **Fix.** The print keeps clear of the words, and the controls have a dark woven label of their own.
- **How it was found.** A script fills the page with the longest names and scores there are, in all four shirts and at a dozen screen sizes, and checks every line of text against the picture behind it.
- **Where.** `.across .layer` and `.label` in `apps/web/app/globals.css`.

### 32. Two servers looked no faster than one (Dec 25)

- **Symptom.** With 1,000 fans, the slowest 5% of deliveries took as long from two servers as from one.
- **Cause.** The way it was measured. nginx, both servers and all the fans were on one laptop, and nginx gives a server one second to answer before it tries the other. Servers this small needed longer.
- **Fix.** Half of the fans connected to each server directly. 95% of deliveries then took under 166 ms, down from 402 ms with one server.
- **Lesson.** The first draft of `SCALING.md` guessed that connections run out first. Measured, memory hardly moves. Sending is what breaks.
- **Where.** `docs/SCALING.md`.

### 33. A white stripe for a thirtieth of a second (Dec 25, `3d6369a`)

- **Symptom.** Found frame by frame in the film for the README. Tapping "Predict" showed a white stripe where the small score should be.
- **Cause.** The small score slides in when you scroll past the big one. It also slid in after a tap, and until it arrived there was a hole.
- **Fix.** After a tap the slide is ended before the page is drawn. It still slides while you scroll.
- **Where.** `MatchCentre.tsx`.

### 34. Ask went quiet in the evening (Dec 25, `091cd1f`, `97a301f`)

- **Symptom.** The quiz went from 37 of 37 in the morning to 34 of 40 in the evening. No answer was wrong, but six questions were told "I can't answer that one right now".
- **Cause.** The free calls of the day were gone: a day of testing, and commentary, which was allowed to take 70% of them. The only provider left was having a slow evening, and most of its answers came after our time limit.
- **Fix.** Commentary has our own phrases to fall back on and a question has nothing, so commentary now gets only 30% of the quick provider. A third free model adds 100 calls a day. A question waits up to ten seconds, and the page says that this one takes longer. The next quiz got 40 of 40.
- **Lesson.** The page and the match never noticed, because nothing that has to work depends on a model.
- **Where.** `COMMENTARY_SHARE` in `apps/server/src/ai/llm.ts`, `BUDGET_MS` in `ask.ts`.

### 35. Half an answer was taken for a whole one (Dec 25, `0f5562f`)

- **Symptom.** One browser test in ten failed, and passed when it was run again. But its picture did not show a slow page. It showed "This page broke while loading".
- **Cause.** The website gives the server 2.5 seconds for the first picture of a match. If the time was up after the answer had begun, reading the rest failed, and `response.json().catch(() => ({}))` turned that into an empty object. The status was still 200, so the page took `{}` for a match and crashed on the balls that were not in it.
- **Fix.** An answer that says "ok" and cannot be read counts as no answer. The page then opens with "Finding the match", and the browser keeps trying. Three tests send half an answer, a page of some other server, and an error without JSON.
- **Lesson.** A test that fails once and then passes has still failed once. Its error said more than running it again did.
- **Where.** `api()` in `apps/web/lib/api.ts`, and `apps/web/test/api.test.ts`.

### 36. The free host was about to switch us off (Dec 26)

- **Symptom.** None yet. Render's billing page said 646 of the month's 750 free hours were used, with 139 still to go until New Year. When they run out, Render stops every free server until the first of the month. That would have been on Dec 28, in the middle of the judging.
- **Cause.** The hours belong to the account, not to a server. An old project of mine was being visited by a monitor every five minutes, so it never slept and used as many hours as the match did.
- **Fix.** The server moved to Azure, on student credit, where the smallest plan stays on. For a while both servers ran on one database. That was already safe, because each ball is stored under one number and only one server can take it. The second one passes on what the first one bowled. In a rehearsal with 40 fans the first server was stopped, and the longest wait for a ball was 2.8 seconds. In the real switch it was 3.4, once, and no ball was missed.
- **What the move broke.** The limit on logins counts per address, and behind a proxy the address is in a header. On Azure we first read `x-client-ip`, and 34 wrong passwords with 34 made-up addresses all got through. Azure passes that header on as it came. `client-ip` is the one it always overwrites. It also has the port in it, which is different every time and has to be cut off.
- **What the old host had done for us.** We compared the two servers one answer at a time and found four more things. Render's proxy zipped big answers and Azure's does not, so 300 balls went from 15 KB to 177 KB: now we zip them. A body that is too big got a 502 from Azure instead of our 413, because we hung up while it was still coming in. Fans on the second server never saw the points for an over, because the first one had scored it: now a server that finds the board changed says so. And each server had its own `JWT_SECRET`, which also makes the key for wicket alerts, so moving would have quietly ended everybody's.
- **Lesson.** Read the small print of a free plan for the whole time it has to last. And check everything again after a move, because the code had not changed and still stopped working.
- **Where.** `clientIp()` in `apps/server/src/net.ts`, `apps/server/src/zip.ts`, `settle()` in `apps/server/src/predictions/service.ts`, `deploy/azure.sh`, and `dueAfterOthers()` in `apps/server/src/sim/runner.ts`.

### 37. Points for an over that had only begun (Dec 26)

- **Symptom.** None that anybody reported. Before the old server was switched off, two agents checked everything the two servers do, and then each checked the other's findings. One of them held a server still for a few seconds around the end of an over. After that, 49 of 84 predictions had the wrong points, and they stayed wrong.
- **Cause.** When an over ends, we score every over that has balls and no points yet. The query counted all stored balls. A server that was a ball or two late found the first balls of the next over, which the other server had already stored, and scored that one as well: "over 9 went for 1 run". Later nobody corrected it, because it had points.
- **Fix.** The query only counts balls up to the one that ended the over. The test stores two balls of the next over first. It gives 3 points too early with the old query, and none with the new one.
- **Lesson.** Every other check ran with both servers on time, and passed. The bug needed one of them to be slow, so a test has to make it slow.
- **Where.** `oversToScore()` in `apps/server/src/db/fans.ts`.

### 38. The last check before handing in was red (Dec 27, `09548da`)

- **Symptom.** A commit that only changed the README failed one of 705 tests: "expected 14 to be 4". The same test had passed on the two commits before it.
- **Cause.** The test puts a fan on the second server in the middle of an over, lets them predict the next one, and compares the result with the balls that fan saw. It took the first result that came. When an earlier test had left a prediction for the over still being bowled, that one came first: 14 runs, of which the fan had only seen the last 4. The server was right. Repeated with three copies at once, the old test failed 9 times out of 39.
- **Fix.** It waits for the result of the over the fan predicted. The overs in it are also longer now, because at 50 ms a ball a whole over was as short as the second server's delay. Then it passed 30 out of 30, and it still fails when the line it is there for is taken out.
- **Lesson.** The same as in entry 35, the other way round: a test that fails once has a reason, even when the reason is in the test.
- **Where.** `apps/server/test/twoServers.test.ts`.

### 39. The live link had no WebSocket (Dec 27)

- **Symptom.** `wss://krikbuzz-match.vercel.app/ws` answered 404. The match page never noticed, because it opens its socket on the server itself. A tester who puts `/ws` behind the link they were given would have found nothing.
- **Cause.** The website and the server have two addresses. The site passed `/api` on with a rewrite, and a comment said that Vercel does not do that for a socket. That was true for rewrites, and still is: the server gets an ordinary request and says 404.
- **Fix.** Vercel's own functions can hold a socket since October 2026. A route at `/ws` opens one to the server and hands every message through, both ways, with our close codes. It adds one hop, so the page still goes to the server directly. Vercel closes each of these after five minutes, and then `since` does what it is there for.
- **The first version was late once.** It let the fan in and then opened its socket to the server. With 100 fans on the live link, twenty of them reconnecting took up to 949 ms, and one ball of 5,255 took 1,011. The order that `join()` in the hub uses was right here too: be in the match first, hold what comes, then let the fan in. After that the slowest reconnect was 168 ms. In the last run 100 fans stayed for 280 seconds: 11,650 deliveries, none missed, and the slowest took 503 ms.
- **Lesson.** Try the address you hand in, exactly as somebody else would use it, and not only the page behind it.
- **Where.** `apps/web/app/ws/route.ts`, and the last test in `apps/web/e2e/watch.spec.ts`.

## Where the build differs from the plan

`CLAUDE.md` was written before the first line of code. These parts of it were changed on purpose.

| The plan                                                             | What was built                                                        | Why                                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Neon for the database                                                | Supabase                                                              | Neon's free hours run out in the middle of January                                                                         |
| Render for the server                                                | Azure, after five days on Render                                      | the free hours would have run out during the judging (entry 36)                                                            |
| `bcryptjs`                                                           | `bcrypt`                                                              | the first one hashes on the thread that bowls (entry 3)                                                                    |
| A leader with a 10 second lock in Redis                              | the database decides who bowls                                        | when a leader dies, its lock takes up to 10 s to run out, and the contest wants a ball every 3 s                           |
| Without a model, hold back a fan who was blocked in the last 24 h    | let the message through once the word filter has                      | a judge who tries an insult first and a normal message second would find the chat broken whenever a free limit has run out |
| A library for the service worker                                     | 90 lines of our own                                                   | it has three jobs, and all of them can be read                                                                             |
| Commentary for every ball from a model, or a library of saved lines  | a model gets three balls at a time, and our own phrases fill the gaps | the free limits allow about one call for every three balls                                                                 |
| Logging in to predict and chat                                       | a guest account with the first tap                                    | nobody fills in a form in the middle of an over                                                                            |
| A dark "floodlight" look                                             | the shirt of the team that is batting                                 | the dark version looked like every other app                                                                               |
| "Call over 18"                                                       | "Predict"                                                             | everyone knows what it means                                                                                               |
| Messages that say when an over opens and locks                       | none                                                                  | it follows from the last ball, and the server and the page work it out with the same function                              |
| An all-time leaderboard next to the one for this match               | only this match                                                       | the brief asks for one, and everybody starts each match level                                                              |
| Ten logins a minute for an address, ten questions a minute for a fan | thirty and twenty                                                     | a room full of judges can share one address                                                                                |
| A pause by the admin ends after ten minutes                          | after one                                                             | nobody should find the match standing still                                                                                |
| A time machine, and commentary in Hinglish                           | left out                                                              | the brief does not ask for them                                                                                            |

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
| How do two servers share one match?                    | `insertBall()` in `apps/server/src/db/queries.ts`, `follow()` in `sim/runner.ts`, `realtime/bus.ts`     |
| How does a wicket reach a closed page?                 | `apps/server/src/push/alerts.ts`, then `push` in `apps/web/public/sw.js`                                |
| How does the page open without a connection?           | `apps/web/public/sw.js`, `apps/web/lib/saved.ts`                                                        |
