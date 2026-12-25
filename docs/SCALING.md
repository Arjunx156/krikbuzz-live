# What breaks first at 100,000 fans

**Sending.** Writing one ball to one fan takes about 0.04 ms of a processor core. For 100,000 fans that is 4 seconds of work, and the next ball is due in 2.5. Ten servers with a core each bring it down to about 0.4 seconds, and adding servers is [already built](../ARCHITECTURE.md#two-servers-one-match).

That is worked out from the tests below. Nobody here has had 100,000 fans yet.

## What was measured

Each server had a tenth of a core and 512 MB of memory, the same as the free plan the live site runs on. Servers and fans ran on one laptop, so there is no internet in these numbers. Fans of the live site add about 90 ms for that.

| One server | Half of all balls within | 95% within | Slowest | Memory | What happened                                                      |
| ---------- | ------------------------ | ---------- | ------- | ------ | ------------------------------------------------------------------ |
| 100 fans   | 10 ms                    | 104 ms     | 194 ms  | 94 MB  |                                                                    |
| 300 fans   | 16 ms                    | 112 ms     | 208 ms  | 98 MB  |                                                                    |
| 600 fans   | 39 ms                    | 201 ms     | 213 ms  | 106 MB |                                                                    |
| 1,000 fans | 194 ms                   | 402 ms     | 503 ms  | 110 MB | 21 seconds to let everyone in                                      |
| 2,000 fans | 319 ms                   | 695 ms     | 811 ms  | 119 MB | 260 could not get in within a minute, and one ball came 1.1 s late |

| Two servers, half of the fans on each | Half of all balls within | 95% within | Slowest | What happened                        |
| ------------------------------------- | ------------------------ | ---------- | ------- | ------------------------------------ |
| 1,000 fans                            | 27 ms                    | 166 ms     | 185 ms  | 15 seconds to let everyone in        |
| 2,000 fans                            | 167 ms                   | 554 ms     | 792 ms  | 163 could not get in within a minute |

No fan missed a ball or got one twice, at any size. Two servers with 2,000 fans do about as well as one with 1,000, which is the point of having two.

These fans connected to the servers directly. With nginx in between on the same laptop, 607 of 2,000 were turned away: servers this small took longer than nginx's limit of one second to answer so many new connections. A load balancer for a real crowd needs a machine of its own, and more patience.

### Killing servers

100 fans watched through nginx for 78 seconds while server A was killed and brought back, then server B, and then Redis was restarted.

| What                                           | Result                            |
| ---------------------------------------------- | --------------------------------- |
| Balls missed or sent twice                     | 0                                 |
| Connections lost and made again                | 157                               |
| Longest wait for a ball, reconnecting included | 3.8 s                             |
| At the end                                     | everyone had the same newest ball |

## In the order it would happen

### 1. Sending

A ball is turned into JSON once, and the same string goes to everyone. What is left is handing it to every socket, on one thread. That work splits cleanly: each server sends only to its own fans. Past ten servers or so, sending would get a tier of its own, away from the API.

### 2. Everyone arriving at once

Letting one fan in takes about 2 ms, fifty times as much as sending them a ball. If a network blip throws 100,000 fans out, ten servers need about 20 seconds to take them all back. Three things soften it today. The last 600 balls, about 25 minutes, come from memory and not from the database. The page waits a random moment before it reconnects, and longer after every try. And the page itself is put together and zipped once per ball, however many people open it.

Next would be letting a CDN answer `/balls?since=`, because old balls never change.

### 3. Chat

A message goes to everyone, so its cost is writers times readers. With 100,000 of both, no screen could show it all anyway. Split fans into rooms of a few hundred, slow a busy room down, and let one call to a model judge several messages.

### 4. Asking the match

Commentary costs the same for one fan or a million, because each ball is described once. Questions do not: every one can mean two calls to a model. Code already answers the common ones without a model. Next is keeping each answer until the next ball, since most people ask the same few things.

### 5. Logins

Checking a password is slow on purpose. It runs on a background thread, one at a time, so a rush forms a queue and the match goes on. At this size, logins belong on their own service.

### 6. The leaderboard

Points are added up once per over, not per ball, and everyone gets the same top ten. At this size the sum should be kept for each fan, and not worked out again from every prediction.

## What does not break

**The database.** Balls are one insert every 2.5 seconds, however many fans are watching.

**Memory.** A connected fan takes about 15 KB in Node, so 10,000 of them fit in 150 MB.
