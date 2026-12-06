import {
    infiniteQueryOptions,
    mutationOptions,
    type QueryClient,
} from '@tanstack/solid-query';
import { authKeys } from '@shared/api/auth-keys';
import { api, request } from '@shared/api/client';
import { cursorPages, removeItem } from '@shared/api/paged-list';
import { endSession } from '@shared/api/session-provider';
import type { Session } from '@shared/api/types';

export const sessionKeys = {
    all: ['sessions'] as const,
    mine: () => [...sessionKeys.all, 'mine'] as const,
};

/** The signed-in user's sessions, a page at a time. */
export const sessionsInfiniteQuery = () =>
    infiniteQueryOptions({
        queryKey: sessionKeys.mine(),
        queryFn: async ({ pageParam, signal }) => {
            const page = await request(
                api.GET('/api/v1/sessions', {
                    params: { query: { After: pageParam, Limit: 20 } },
                    signal,
                })
            );
            return { items: page.data, next: page.nextCursor ?? null };
        },
        ...cursorPages,
    });

/**
 * One session: its row goes, with no request for the list. The user is
 * asked again: revoking this device's own answers 401, which ends the
 * session here too.
 */
export const revokeSessionMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...sessionKeys.all, 'revoke'] as const,
        mutationFn: (id: string) =>
            request(
                api.DELETE('/api/v1/sessions/{id}', {
                    params: { path: { id } },
                })
            ),
        onSuccess: (_, id) => {
            removeItem<Session>(
                queryClient,
                sessionKeys.mine(),
                id,
                (session) => session.id
            );
            return queryClient.invalidateQueries({ queryKey: authKeys.me() });
        },
    });

/**
 * Every session of the user, this one included: signed out here at once,
 * with nothing to ask again.
 */
export const revokeAllSessionsMutation = () =>
    mutationOptions({
        mutationKey: [...sessionKeys.all, 'revoke-all'] as const,
        mutationFn: () => request(api.DELETE('/api/v1/sessions')),
        onSuccess: () => endSession(),
    });
