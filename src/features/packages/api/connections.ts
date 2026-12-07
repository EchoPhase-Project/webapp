import { queryOptions } from '@tanstack/solid-query';
import { api, request } from '@shared/api/client';
import type { ConnectionSummary } from '@shared/api/types';
import {
    changedRule,
    refreshOf,
    removedRule,
    type RealtimeRules,
} from '@shared/api/realtime-rules';

// Connections: the caller's, to map those a package uses onto when it is
// installed. The webapp has no page of its own for them yet.

export const connectionKeys = {
    all: ['connections'] as const,
    mine: () => [...connectionKeys.all, 'mine'] as const,
};

/** The caller's connections. */
export const myConnectionsQuery = () =>
    queryOptions({
        queryKey: connectionKeys.mine(),
        queryFn: ({ signal }) =>
            request<ConnectionSummary[]>(
                api.GET('/api/v1/connections', { signal })
            ),
    });

/**
 * A connection added, changed (its status, its account) or removed
 * elsewhere: the caller's connections are asked again.
 */
export const connectionRealtime: RealtimeRules = {
    events: {
        'connection.changed': changedRule(
            (e) => e.connection,
            (_, queryClient) => refreshOf(connectionKeys.all)(queryClient),
            refreshOf(connectionKeys.all)
        ),
        'connection.removed': removedRule(
            (e) => e.connection,
            (_, queryClient) => refreshOf(connectionKeys.all)(queryClient),
            refreshOf(connectionKeys.all)
        ),
    },
    keys: [connectionKeys.all],
};
