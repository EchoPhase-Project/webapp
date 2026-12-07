# Realtime gateway

The gateway sends events to your bot or script as they happen: a run starts or ends, a notification arrives, a connection needs you to sign in again. It is one WebSocket per client. This page is for people who write such a client.

## The description

The whole protocol is described in AsyncAPI 3, in `asyncapi.json`. The event payloads are schemas in the REST API's `openapi.json`, which `asyncapi.json` refers to. Each server release publishes the two files together, from releases after 0.11.0:

`oras pull ghcr.io/echophase-project/openapi:<version>`

Use the version of the server you connect to. A code generator for AsyncAPI or OpenAPI can make your types from these files.

## Connect

1. Get an access token: create a client on the [API clients](/api-clients) page, then send its id and secret to `POST /api/v1/auth/token` with `grant_type=client_credentials`. The token is short-lived; get a new one when it expires.
2. Open `wss://<host>/api/v1/gateway` with the header `Authorization: Bearer <token>`.
3. Send a handshake with the intents you want. Until then the connection gets no events.

Every message is a JSON text message. Protocol messages are `{ "op": <code>, "d": <payload> }`. Events are `{ "type": "…", "id": "…", … }`.

## Handshake and intents

An intent is a group of events. Ask for the ones you need:

- `blocks`: your runs (started, progress, a failed block, done).
- `notifications`: new, read and deleted notifications.
- `connections`: your connections (changed, removed, needs signing in again; a Discord gateway that stopped).
- `notes`, `workflows` (packages and workflows), `files`, `api_clients`: changes of these items.
- `login`: your sessions (a new sign-in, a session ended).
- `account`: your profile.
- `impersonation`: someone started acting as you.

`{ "op": 0, "d": { "intents": ["blocks", "notifications"] } }`

The server answers with `op` 1, the handshake ack: the intents you got, `heartbeatInterval` in milliseconds, `resync` and `cursor`. If your token does not allow an intent, the server answers with `op` 9 (error) instead. `GET /api/v1/gateway/intents` lists every intent and whether your token allows it. To change the intents later, send `op` 6 (adjust) with the full new list.

## Changes of your data

When an item you can read changes, the gateway sends `<noun>.changed` with its `id` and `stamp`, or `<noun>.removed` with its `id`: for example `{ "type": "note.changed", "note": { "id": "…", "stamp": "…" } }`. The event does not carry the item: load it again from the REST API, with your own access. If you hold the item with the same `stamp`, you have the change already (you made it). A `stamp` of `null` means: load it again. Items shared with you send these events too, and an item no longer shared with you sends `removed`.

## Keep it open

Send `{ "op": 4 }` (ping) every half `heartbeatInterval`; the server answers `op` 5 (pong). A connection that stays silent for a whole interval is closed with code 1008.

## Resume after a reconnect

Logged events carry an `id`. Keep the `id` of the last event you handled. When you connect again, send it in the handshake as `lastEventId`:

`{ "op": 0, "d": { "intents": ["blocks"], "lastEventId": "<id>" } }`

- The server then sends what you missed in `op` 10 (replay) messages, oldest first, before any new event.
- The replay starts a few seconds early, so it can repeat events you have. Drop an event whose `id` you have handled.
- If the events cannot be replayed (too old, too many), the ack says `"resync": true`. Load again what you keep from the REST API, then go on from `cursor`.
- Until you handle an event, `cursor` in the ack is the id to send next time.
- `block_run.progress` is not logged: it has no `id` and is not replayed.
- A connection in a shard pool (`shardPool` in the handshake) gets no replay.

## Close codes

- 1000: you sent `op` 2 (disconnect).
- 1001: the server restarts. Reconnect and resume.
- 1008: the token expired or was revoked, or a heartbeat was missed. Get a new token, then reconnect and resume.
- 4000: the session ended (signed out or revoked). Do not reconnect with it.
