# ADR-0021: Live chat over Socket.io

- **Status:** Accepted
- **Date:** 2026-11-17
- **Hat:** System architect + Software engineer + DevOps engineer

## Context

Until now a conversation refreshed by polling every 15 seconds ([ADR-0009](0009-leads-messaging-notifications.md)). Phase 5 asks for chat that updates live, with typing and read indicators. The API is stateless and may run on several instances, the web app keeps its tokens in httpOnly cookies that page scripts cannot read, and the Android app will use the same channel.

## Decision

### Sockets push; REST remains the source of truth

- **Sending is still `POST /threads/{id}/messages`.** The message is validated, stored and notified exactly as before. Only then is it pushed to the open sessions of both participants.
- **A client without a socket loses nothing.** It polls, as before. The web inbox polls every 15 seconds while disconnected and every 60 seconds while connected, as a safety net.
- **No business rule moved into the socket layer.** Access checks reuse `MessagingService.access`; non-participants get nothing and learn nothing.

### Socket.io on the API, scaled with Redis

- **Server:** a NestJS gateway (`ChatGateway`) on the same port as the HTTP API, path `/api/v1/socket` (not under `/api/v1/realtime`: Socket.io would swallow the REST ticket route there). Socket.io was named in the brief; it adds reconnection, heartbeats and rooms.
- **Scaling:** `@socket.io/redis-adapter` publishes room events through Redis, so a message handled by one API instance reaches sockets held by another. Redis is already a dependency.
- **Rooms:** each socket joins `user:<id>`. Events are addressed to users, which reaches every device (phone and laptop) and needs no per-thread bookkeeping.

### Authentication

| Client  | Handshake `auth`      | How it gets it                                                                                          |
| ------- | --------------------- | ------------------------------------------------------------------------------------------------------- |
| Web     | `{ ticket }`          | `POST /realtime/ticket` through the BFF, which adds the cookie. The access token never reaches scripts. |
| Android | `{ token }` (or same) | The access token it already holds.                                                                      |

- **Tickets** are random, stored hashed in Redis for 60 seconds, and consumed on first use (`GETDEL`). Every reconnect fetches a new one.
- **Blocked users** are refused at connect and disconnected on their next event, using the same Redis marker as the HTTP guard ([ADR-0012](0012-admin-back-office.md)).
- A connection is authenticated once. A web socket can outlive the 15-minute access token, which is acceptable because it only receives events addressed to that user and the block check runs on every client event.

### Events

| Event           | Direction       | Payload                       | Meaning                                                         |
| --------------- | --------------- | ----------------------------- | --------------------------------------------------------------- |
| `message:new`   | server → client | `{ threadId, message }`       | A message in one of my threads, with `mine` set for me.         |
| `thread:typing` | both            | `{ threadId, typing, name? }` | The other side is typing (client sends `{ threadId, typing }`). |
| `thread:read`   | both            | `{ threadId, at? }`           | The other side read my messages (client: "I have it open").     |

- **`message:new` is announced after commit** at every place a message is written: replies, the first message of an enquiry, quotations and their accept or decline notes. A failure to announce is logged and never fails the request.
- **Read receipts** are written to the database by the same code the REST endpoint uses, so the two paths cannot disagree.
- **Typing** is sent at most every 2.5 seconds while the draft changes and is dropped by the receiver after 4 seconds. It is never stored.
- **Abuse limits:** payloads are validated with Zod and ignored if malformed; each socket may send 30 events per 10 seconds; frames are capped at 16 KB.

### Edge

- Caddy proxies WebSocket upgrades without extra configuration. The local nginx gateway got an explicit upgrade block for `/api/v1/socket/`.
- The API pings every 25 seconds so idle proxies keep the connection open.
- CORS follows the API's allow-list.

## Consequences

- **Presence ("online now") is not part of this.** It would need per-user connection tracking and raises privacy questions.
- **Messages from guest buyers (no account) have no socket.** They are delivered by email, as before.
- **Attachments are unchanged.** They upload to Cloudinary and travel as message attachments.
- **A new moving part to operate.** Long-lived connections count against the API's file-descriptor limit and keep instances alive longer on deploy. The staging VPS is nowhere near a limit; revisit the draining behaviour before production.
- **Rolling deploys** drop sockets; Socket.io reconnects automatically with a fresh ticket.
- **Android** uses the same contract. `packages/shared/src/realtime.ts` holds the names, payloads and the two cache helpers, as the spec for the Kotlin client.
- **Verified here:** unit tests with real Socket.io sockets in-process (authentication, delivery to every session, typing, rate limit). Not verified: two API instances through a real Redis, and the browser flow. Test both on staging.
