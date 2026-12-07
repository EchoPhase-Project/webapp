import type { DataTag, QueryClient, QueryKey } from '@tanstack/solid-query';
import { isRecord } from '@shared/lib/is-record';
import type { RealtimeEvent } from './types';

/** A server event as the gateway sends it: `{ type, ...data }`, unchecked. */
export type RealtimeEventData = { type: string; [key: string]: unknown };

/** The type of each event the contract describes. */
export type RealtimeEventType = RealtimeEvent['type'];

/** The contract's event of one type. */
export type RealtimeEventOf<T extends RealtimeEventType> = Extract<
    RealtimeEvent,
    { type: T }
>;

/**
 * An event as it arrives, of a type the client follows (`'*'`: any). Its
 * field names come from the contract, so a field the server renamed fails
 * the compiler where it is read; its values are `unknown` until checked,
 * as an older server or another instance can send anything.
 */
export type IncomingEvent<T extends RealtimeEventType | '*'> = Unchecked<
    T extends RealtimeEventType ? RealtimeEventOf<T> : RealtimeEvent
>;

type Unchecked<E extends RealtimeEvent> = {
    readonly type: E['type'];
} & { readonly [K in Exclude<keyof E, 'type'>]?: unknown };

/**
 * One event type's cache change. `parse` checks the shape and gives the
 * data in the contract's types; `apply` changes the cache from it. An
 * unknown shape calls `fallback` with a warning, and is never patched
 * blindly; with no `fallback` it is dropped (a preview, such as run
 * progress, that a later event or the API corrects).
 */
export interface RealtimeRule<E extends RealtimeEventType, T> {
    parse: (event: IncomingEvent<E>) => T | undefined;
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
    events: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each rule has its own parsed type
        [E in RealtimeEventType]?: RealtimeRule<E, any>;
    };
    keys: QueryKey[];
    resync?: (queryClient: QueryClient) => void;
}

/** The item of a `<noun>.changed` event: its id, and its stamp after the change. */
export interface ChangedItem {
    id: string;
    stamp: string | null;
}

/** The `{ id, stamp }` of a change event, checked; undefined for another shape. */
export function changedItemOf(value: unknown): ChangedItem | undefined {
    if (!isRecord(value)) return undefined;
    const { id, stamp } = value;
    if (typeof id !== 'string') return undefined;
    if (stamp != null && typeof stamp !== 'string') return undefined;
    return { id, stamp: stamp ?? null };
}

/** The id of a `<noun>.removed` event, checked; undefined for another shape. */
export function removedIdOf(value: unknown): string | undefined {
    if (!isRecord(value)) return undefined;
    return typeof value.id === 'string' ? value.id : undefined;
}

/**
 * Whether the cache holds the item at this stamp already: the change was
 * made here (this tab saved it and kept the answer), nothing to load. The
 * key is a query's (`noteQuery(id).queryKey`), whose data must have a
 * stamp: a key of data without one does not compile, as it could never
 * match.
 */
export function heldAtStamp(
    queryClient: QueryClient,
    queryKey: DataTag<QueryKey, { stamp: string }, unknown>,
    item: ChangedItem
): boolean {
    if (!item.stamp) return false;
    return queryClient.getQueryData(queryKey)?.stamp === item.stamp;
}

/**
 * The rule of a `<noun>.changed` event: `field` picks the `{ id, stamp }`
 * of the event (`(e) => e.note`), `apply` reacts to it, `fallback` covers an
 * event of another shape.
 */
export const changedRule = <E extends RealtimeEventType>(
    field: (event: IncomingEvent<E>) => unknown,
    apply: (item: ChangedItem, queryClient: QueryClient) => void,
    fallback: (queryClient: QueryClient) => void
): RealtimeRule<E, ChangedItem> => ({
    parse: (event) => changedItemOf(field(event)),
    apply,
    fallback,
});

/** The rule of a `<noun>.removed` event: as `changedRule`, with the id. */
export const removedRule = <E extends RealtimeEventType>(
    field: (event: IncomingEvent<E>) => unknown,
    apply: (id: string, queryClient: QueryClient) => void,
    fallback: (queryClient: QueryClient) => void
): RealtimeRule<E, string> => ({
    parse: (event) => removedIdOf(field(event)),
    apply,
    fallback,
});

/** A fallback (or an apply) that loads the open queries of a key again. */
export const refreshOf =
    (queryKey: QueryKey) =>
    (queryClient: QueryClient): void =>
        void queryClient.invalidateQueries({ queryKey });

/** Builds a rule with its parsed type checked between `parse` and `apply`. */
export const realtimeRule = <E extends RealtimeEventType, T>(
    rule: RealtimeRule<E, T>
): RealtimeRule<E, T> => rule;

/** What the rules need of the realtime gateway (or a test's stand-in). */
export interface RealtimeFeed {
    subscribe: <T extends RealtimeEventType | '*'>(
        type: T,
        handler: (event: IncomingEvent<T>) => void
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
        (Object.keys(rules.events) as RealtimeEventType[]).map((type) =>
            // A loop cannot pair a key's type with its own rule's: bound
            // under the key, a rule only gets events of its type.
            bindRule(
                feed,
                queryClient,
                type,
                rules.events[type] as
                    RealtimeRule<RealtimeEventType, unknown> | undefined
            )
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

// One rule, typed by its event: what the feed gives is what `parse` takes.
function bindRule<E extends RealtimeEventType>(
    feed: RealtimeFeed,
    queryClient: QueryClient,
    type: E,
    rule: RealtimeRule<E, unknown> | undefined
): () => void {
    if (!rule) return () => {};
    return feed.subscribe(type, (event) => {
        const data = rule.parse(event);
        if (data !== undefined) {
            rule.apply(data, queryClient);
        } else if (rule.fallback) {
            console.warn(
                `Realtime: an unexpected ${type} event; fetching instead.`
            );
            rule.fallback(queryClient);
        }
    });
}
