import {
    createContext,
    createEffect,
    createSignal,
    on,
    onCleanup,
    useContext,
    type Accessor,
    type ParentComponent,
} from 'solid-js';
import { useQueryClient } from '@tanstack/solid-query';
import { meQuery, useAuth } from '@shared/api/auth';
import type {
    IncomingEvent,
    RealtimeEventData,
    RealtimeEventType,
    RealtimeFeed,
} from '@shared/api/realtime-rules';
import { gatewayIntentsQuery } from './api';
import {
    Op,
    type ProtocolMessage,
    type RealtimeHandler,
    type RealtimeStatus,
} from './types';

interface RealtimeContextValue {
    status: Accessor<RealtimeStatus>;
    /** Intents the server confirmed for this connection. */
    intents: Accessor<string[]>;
    /** Calls handler for events of type ("*": all); returns the unsubscribe. */
    subscribe: RealtimeFeed['subscribe'];
    /**
     * Calls handler when the gateway is open again after a drop (not on the
     * first connect) and the events sent meanwhile were not replayed: the
     * server answered resync, or keeps no event log. What they keep current
     * must be fetched again. Returns the unsubscribe.
     */
    onReconnect: (handler: () => void) => () => void;
}

const RealtimeContext = createContext<RealtimeContextValue>();

const MaxBackoffMs = 30_000;
/** Ids of recent events kept to drop a replayed one already handled. */
const SeenIds = 500;

/**
 * The realtime gateway for the signed-in user: one WebSocket to /api/v1/gateway,
 * subscribed to the requested intents the token allows. Pings at half the
 * heartbeat interval the server announces; reconnects with backoff after a
 * drop, first asking /auth/me so an expired access token gets refreshed (or
 * a finished session ends the loop). Lives in the session's tree: a new
 * session (sign-in, sign-out) unmounts it, which closes the socket.
 *
 * A reconnect sends the id of the last event handled; the server replays
 * what came after it (op Replay) before live events. Replayed events start a
 * little early: one already handled is dropped by its id. When the server
 * cannot replay (too far behind, or it keeps no log), `onReconnect` handlers
 * refresh what the events keep current.
 */
export const RealtimeProvider: ParentComponent<{ intents?: string[] }> = (
    props
) => {
    const auth = useAuth();
    // Taken now: a context hook, not callable from the handlers below.
    const queryClient = useQueryClient();
    const [status, setStatus] = createSignal<RealtimeStatus>('idle');
    const [intents, setIntents] = createSignal<string[]>([]);
    const handlers = new Map<string, Set<RealtimeHandler>>();
    const reconnectHandlers = new Set<() => void>();
    // Opened once in this session: the next ack follows a drop.
    let opened = false;
    // The last event handled (or the ack's cursor before any): sent on a reconnect.
    let lastEventId: string | undefined;
    const seen = new Set<string>();

    let socket: WebSocket | undefined;
    let pingTimer: number | undefined;
    let retryTimer: number | undefined;
    let failures = 0;
    let wanted = false;

    // What the app's pages show; the server allows only those the token may have.
    const wantedIntents = () =>
        props.intents ?? [
            'blocks',
            'connections',
            'notifications',
            'notes',
            'workflows',
            'files',
            'login',
            'api_clients',
            'account',
        ];

    const dispatch = (event: RealtimeEventData) => {
        for (const key of [event.type, '*'])
            handlers.get(key)?.forEach((handler) => {
                try {
                    handler(event);
                } catch (err) {
                    console.error('Realtime handler failed:', err);
                }
            });
    };

    // An event with an id is handled once: a replay overlaps what came live.
    const receive = (event: RealtimeEventData) => {
        if (typeof event.id === 'string') {
            if (seen.has(event.id)) return;
            seen.add(event.id);
            if (seen.size > SeenIds)
                seen.delete(seen.values().next().value as string);
            lastEventId = event.id;
        }
        dispatch(event);
    };

    const send = (message: ProtocolMessage) => {
        if (socket?.readyState === WebSocket.OPEN)
            socket.send(JSON.stringify(message));
    };

    // Only the intents the token may have: asking for others is an error.
    const allowedIntents = async (): Promise<string[]> => {
        const all = await queryClient
            .fetchQuery({ ...gatewayIntentsQuery(), staleTime: 0 })
            .catch(() => undefined);
        if (!all) return [];
        const allowed = new Set(
            all.filter((i) => i.allowed).map((i) => i.name)
        );
        return wantedIntents().filter((name) => allowed.has(name));
    };

    const stopTimers = () => {
        window.clearInterval(pingTimer);
        window.clearTimeout(retryTimer);
        pingTimer = retryTimer = undefined;
    };

    const connect = async () => {
        if (!wanted) return;
        setStatus(failures === 0 ? 'connecting' : 'reconnecting');
        // Fetched again on every (re)connect; this connection keeps its snapshot.
        const initialIntents = await allowedIntents();
        if (!wanted) return;

        const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
        const ws = new WebSocket(`${scheme}://${location.host}/api/v1/gateway`);
        socket = ws;

        ws.onopen = () =>
            send({
                op: Op.Handshake,
                d: {
                    intents: initialIntents,
                    ...(lastEventId ? { lastEventId } : {}),
                },
            });

        ws.onmessage = (message) => {
            let data: ProtocolMessage | RealtimeEventData;
            try {
                data = JSON.parse(message.data as string) as
                    ProtocolMessage | RealtimeEventData;
            } catch {
                return;
            }

            if ('op' in data) {
                const protocol = data as ProtocolMessage;
                if (protocol.op === Op.HandshakeAck) {
                    failures = 0;
                    setIntents(protocol.d?.intents ?? []);
                    setStatus('open');
                    const cursor = protocol.d?.cursor ?? undefined;
                    const resync = protocol.d?.resync === true;
                    // No id yet, or the old one is no use: go on from here.
                    if (cursor && (!lastEventId || resync))
                        lastEventId = cursor;
                    // Missed events not replayed (too far behind, or no log
                    // on the server): what they keep current is fetched again.
                    if (opened && (resync || !cursor))
                        reconnectHandlers.forEach((handler) => {
                            try {
                                handler();
                            } catch (err) {
                                console.error(
                                    'Realtime reconnect handler failed:',
                                    err
                                );
                            }
                        });
                    opened = true;
                    const interval =
                        (protocol.d?.heartbeatInterval ?? 45_000) / 2;
                    window.clearInterval(pingTimer);
                    pingTimer = window.setInterval(
                        () => send({ op: Op.Ping }),
                        interval
                    );
                } else if (protocol.op === Op.Replay) {
                    for (const event of protocol.d?.events ?? [])
                        if (
                            typeof event === 'object' &&
                            event !== null &&
                            typeof (event as RealtimeEventData).type ===
                                'string'
                        )
                            receive(event as RealtimeEventData);
                } else if (protocol.op === Op.Error) {
                    console.warn(
                        'Realtime gateway error:',
                        protocol.d?.message
                    );
                }
                return;
            }

            const event = data;
            if (typeof event.type === 'string') receive(event);
        };

        ws.onclose = () => {
            if (socket !== ws) return;
            socket = undefined;
            window.clearInterval(pingTimer);
            setIntents([]);
            if (!wanted) {
                setStatus('idle');
                return;
            }
            setStatus('reconnecting');
            failures++;
            const delay =
                Math.min(MaxBackoffMs, 1000 * 2 ** (failures - 1)) *
                (1 + Math.random() / 2);
            retryTimer = window.setTimeout(async () => {
                // Refreshes an expired access token through the refresh
                // cookie. Null (a 401): the session is over, and watchUser
                // ends it, which unmounts this provider.
                const me = await queryClient
                    .fetchQuery({ ...meQuery(), staleTime: 0 })
                    .catch(() => undefined);
                if (me === null) return;
                void connect();
            }, delay);
        };
    };

    const disconnect = () => {
        wanted = false;
        stopTimers();
        const ws = socket;
        socket = undefined;
        if (ws && ws.readyState <= WebSocket.OPEN) ws.close(1000, 'Signed out');
        setIntents([]);
        setStatus('idle');
    };

    createEffect(
        on(auth.isAuthenticated, (signedIn) => {
            if (signedIn && !wanted) {
                wanted = true;
                failures = 0;
                void connect();
            } else if (!signedIn && wanted) {
                disconnect();
            }
        })
    );

    onCleanup(disconnect);

    // Typed by its event for the caller; kept as any event here: dispatch
    // gives a handler only events of its type.
    const subscribe: RealtimeFeed['subscribe'] = (type, handler) => {
        const keep = handler as RealtimeHandler;
        let set = handlers.get(type);
        if (!set) handlers.set(type, (set = new Set()));
        set.add(keep);
        return () => set.delete(keep);
    };

    const onReconnect = (handler: () => void) => {
        reconnectHandlers.add(handler);
        return () => reconnectHandlers.delete(handler);
    };

    return (
        <RealtimeContext.Provider
            value={{ status, intents, subscribe, onReconnect }}
        >
            {props.children}
        </RealtimeContext.Provider>
    );
};

export const useRealtime = () => {
    const context = useContext(RealtimeContext);
    if (!context)
        throw new Error('useRealtime must be used within RealtimeProvider');
    return context;
};

/** Handles events of a type for as long as the calling component lives. */
export const useRealtimeEvent = <T extends RealtimeEventType | '*'>(
    type: T,
    handler: (event: IncomingEvent<T>) => void
) => {
    const { subscribe } = useRealtime();
    onCleanup(subscribe(type, handler));
};
