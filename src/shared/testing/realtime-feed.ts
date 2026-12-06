import type {
    IncomingEvent,
    RealtimeEventData,
    RealtimeEventOf,
    RealtimeEventType,
    RealtimeFeed,
} from '@shared/api/realtime-rules';

type Fields<K extends RealtimeEventType> = Omit<RealtimeEventOf<K>, 'type'>;

/**
 * An event as the contract describes it: a fixture that drifts from what
 * the server sends fails the type check.
 */
export const realtimeEvent = <K extends RealtimeEventType>(
    type: K,
    fields: Fields<K>
) => ({ type, ...fields }) as RealtimeEventOf<K>;

/**
 * An event of a shape the contract does not allow (an older or another
 * server): for the checks that must drop it.
 */
export const malformedEvent = <K extends RealtimeEventType>(
    type: K,
    fields: Record<string, unknown> = {}
): IncomingEvent<K> => ({ ...fields, type });

/**
 * A stand-in for the realtime gateway: `emit` sends an event to its
 * subscribers (`emitMalformed` one the contract does not allow),
 * `reconnect` says the gateway is open again after a drop.
 */
export function fakeRealtimeFeed() {
    const handlers = new Map<string, Set<(e: RealtimeEventData) => void>>();
    const reconnects = new Set<() => void>();
    const value: RealtimeFeed = {
        subscribe: (type, handler) => {
            // Kept as any event: emit gives a handler only events of its type.
            const keep = handler as (e: RealtimeEventData) => void;
            let set = handlers.get(type);
            if (!set) handlers.set(type, (set = new Set()));
            set.add(keep);
            return () => {
                set.delete(keep);
                if (set.size === 0) handlers.delete(type);
            };
        },
        onReconnect: (handler) => {
            reconnects.add(handler);
            return () => reconnects.delete(handler);
        },
    };
    return {
        value,
        /** The event types someone follows. */
        handlers,
        /** An event as the contract describes it (see `realtimeEvent`). */
        emit: <K extends RealtimeEventType>(type: K, fields: Fields<K>) =>
            handlers.get(type)?.forEach((h) => h({ type, ...fields })),
        /** An event of a shape the contract does not allow. */
        emitMalformed: (type: string, fields: Record<string, unknown> = {}) =>
            handlers.get(type)?.forEach((h) => h({ ...fields, type })),
        reconnect: () => reconnects.forEach((h) => h()),
    };
}
