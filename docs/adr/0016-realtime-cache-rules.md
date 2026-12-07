# 0016. Realtime events change the cache through rules; components only react

- Status: Accepted
- Date: 2026-12-05 (replay before the refresh and data change events 2026-12-06, rule factories 2026-12-07)

## Context

The gateway pushes events: runs started, stepped and done, notifications,
connection problems. Some of them change data the TanStack cache holds (a
run list, the inbox, the notes); others only need a reaction on screen (a
notice, a live region).

Until now every consumer subscribed to the event bus on its own. Two
functions in `Layout` (`followRunEvents`, `followNoteEvents`) and the
notification bell patched the cache, each in its own way. Nobody could see
in one place which event changes which data. A cache change put on a
component missed every event while that component was not mounted. And
nothing refreshed after a reconnect: events sent while the socket was down
were simply lost, so a run that finished during a drop stayed "running"
until something else refetched the list.

## Decision

A hybrid.

- **Cache changes are rules.** Each feature exports a `RealtimeRules`
  object from its API file (`runRealtime`, `noteRealtime`,
  `notificationRealtime`), next to its query keys and mutations. A rule
  names an event type, parses the event's shape, and applies a cache
  change; an unknown shape warns and calls the rule's `fallback`
  (usually an invalidation), never a blind patch.
- **One binding per session.** `app/realtime-rules.ts` collects the
  features' rules (shared code cannot import features) and `Layout` binds
  them with `bindRealtimeRules` to the session's QueryClient. They live
  exactly as long as the session.
- **UI reactions stay subscribers.** A notice, an announcement or a focus
  change still uses `useRealtimeEvent` in its component. The bell now only
  announces; the inbox merge is a rule.
- **Refresh after a reconnect.** The provider calls `onReconnect` handlers
  on a handshake ack that follows a drop (not on the first connect) when
  the missed events were not replayed.
  The binding then invalidates each feature's `keys` once with
  `refetchType: 'active'` (open queries refetch, closed ones only go
  stale) and runs its `resync` for data only events write (the runs' live
  entries are removed).

The policy for a rule: patch the cache when the event carries the data;
invalidate when it only says that something changed; patch frequent
previews (run progress) and never invalidate per event.

## Alternatives considered

- **Only a table of rules, no subscribers.** It has no place for UI
  reactions such as an announcement, which belong to a component.
- **Only subscribers, as before.** No overview, a rule's lifetime tied to a
  component, and no single place to hang the reconnect refresh. Each
  subscriber would need its own reconnect handling, as the bell had.
- **Refetch everything after a reconnect** (`invalidateQueries()` with no
  key). Simple, but it also refetches data no event touches. The keys of
  the rules name exactly what events keep current.

## Consequences

- One place shows which event changes which cached data, and the rules are
  plain functions, tested with a QueryClient and a fake feed
  (`fakeRealtimeFeed`).
- A new event that changes data needs a rule in its feature's API file and
  a test; the structure test allows the `…Realtime` export name.
- Events lost during a drop are covered by the refetch, at the cost of one
  request per open query after each reconnect. Since the server's event log
  (server ADR 0004), the provider sends the last event id and the server
  replays what came after it, so the refresh runs only when the server
  answers `resync` (too far behind) or keeps no log.
- A run still busy after a reconnect loses its failure list until its next
  event; its step count comes back with the next progress event.
