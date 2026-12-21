# What breaks first at 100,000 fans

In the order it would happen.

## 1. Connections per server

Every open socket costs kernel buffers plus some memory in Node, so one small server runs out somewhere in the tens of thousands. The fix is more servers behind a load balancer that supports WebSockets, with Redis pub/sub between them: one server bowls and publishes, all of them pass it on to their own fans. The hub already takes a ball and sends it to whoever is in the room, so only the step before `publish()` changes.

## 2. Sending

100,000 sends every 2.5 seconds is too much for one thread. The ball is already turned into JSON once and the same string goes to everyone, so what is left is the sending itself, and that splits cleanly across servers. Past that, a separate tier that only fans out, away from the API.

## 3. Everyone reconnecting at once

A network blip sends tens of thousands of fans back in the same second, each asking for what they missed. What helps today is that the last 600 balls, about 25 minutes, are served from memory without touching the database. The web client will also wait a random moment before it reconnects. Next would be keeping those balls in a Redis stream so a new server starts warm, and letting a CDN cache `/balls?since=`, since old balls never change.

## 4. Logins

Password hashing is slow on purpose. It runs on a background thread, one at a time, so a rush of logins forms a queue instead of holding up the match. At this size, auth belongs on its own service.

## What does not break

Writing balls to the database. It is one insert every 2.5 seconds however many fans are watching.
