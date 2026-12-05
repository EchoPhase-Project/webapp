import type { QueryClient, QueryKey } from '@tanstack/solid-query';

/** A server event as the gateway sends it: `{ type, ...data }`. */
export type RealtimeEventData = { type: string; [key: string]: unknown };

/**
 * One event type's cache change. `parse` checks the shape (events are not in
 * the API contract yet: nothing else checks them); `apply` changes the cache
 * from what it parsed. An unknown shape calls `fallback` with a warning, and
 * is never patched blindly; with no `fallback` it is dropped (a preview,
 * such as run progress, that a later event or the API corrects).
 */
export interface RealtimeRule<T> {
    parse: (event: RealtimeEventData) => T | undefined;
    apply: (data: T, queryClient: QueryClient) => void;
    fallback?: (queryClient: QueryClient) => void;
}

/**
 * A feature's realtime rules: the events it follows, and the data they keep
 * current. After a reconnect the events sent during the drop are lost, so
 * `keys` are fetched again (the open queries; the others only go stale) and
 * `resync` clears what only events write.
 */
export interface RealtimeRules {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each rule has its own parsed type
    events: Record<string, RealtimeRule<any>>;
    keys: QueryKey[];
    resync?: (queryClient: QueryClient) => void;
}

/** Builds a rule with its parsed type checked between `parse` and `apply`. */
export const realtimeRule = <T>(rule: RealtimeRule<T>): RealtimeRule<T> => rule;

/** What the rules need of the realtime gateway (or a test's stand-in). */
export interface RealtimeFeed {
    subscribe: (
        type: string,
        handler: (event: RealtimeEventData) => void
    ) => () => void;
    /** Calls handler each time the gateway is open again after a drop. */
    onReconnect: (handler: () => void) => () => void;
}

/**
 * Applies the rules of all features to the session's cache for as long as
 * the session lives; returns the unbind. One handler per rule; after a
 * reconnect, each feature's keys fetched again once.
 */
export function bindRealtimeRules(
    feed: RealtimeFeed,
    queryClient: QueryClient,
    all: RealtimeRules[]
): () => void {
    const stops = all.flatMap((rules) =>
        Object.entries(rules.events).map(([type, rule]) =>
            feed.subscribe(type, (event) => {
                const data: unknown = rule.parse(event);
                if (data !== undefined) {
                    rule.apply(data, queryClient);
                } else if (rule.fallback) {
                    console.warn(
                        `Realtime: an unexpected ${type} event; fetching instead.`
                    );
                    rule.fallback(queryClient);
                }
            })
        )
    );
    stops.push(
        feed.onReconnect(() => {
            for (const rules of all) {
                rules.resync?.(queryClient);
                for (const queryKey of rules.keys)
                    void queryClient.invalidateQueries({
                        queryKey,
                        refetchType: 'active',
                    });
            }
        })
    );
    return () => stops.forEach((stop) => stop());
}
