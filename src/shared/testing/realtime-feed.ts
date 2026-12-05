import type {
    RealtimeEventData,
    RealtimeFeed,
} from '@shared/api/realtime-rules';

/**
 * A stand-in for the realtime gateway: `emit` sends an event to its
 * subscribers, `reconnect` says the gateway is open again after a drop.
 */
export function fakeRealtimeFeed() {
    const handlers = new Map<string, Set<(e: RealtimeEventData) => void>>();
    const reconnects = new Set<() => void>();
    const value: RealtimeFeed = {
        subscribe: (type, handler) => {
            let set = handlers.get(type);
            if (!set) handlers.set(type, (set = new Set()));
            set.add(handler);
            return () => {
                set.delete(handler);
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
        emit: (type: string, e: { [key: string]: unknown } = {}) =>
            handlers.get(type)?.forEach((h) => h({ type, ...e })),
        reconnect: () => reconnects.forEach((h) => h()),
    };
}
