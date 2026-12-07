import {
    mutationOptions,
    queryOptions,
    type QueryClient,
} from '@tanstack/solid-query';
import { api, request } from '@shared/api/client';
import type { ApiClientInput } from '@shared/api/types';
import {
    changedRule,
    refreshOf,
    removedRule,
    type RealtimeRules,
} from '@shared/api/realtime-rules';

export const apiClientKeys = {
    all: ['api-clients'] as const,
    mine: () => [...apiClientKeys.all, 'mine'] as const,
};

/** The signed-in user's API clients. */
export const apiClientsQuery = () =>
    queryOptions({
        queryKey: apiClientKeys.mine(),
        queryFn: ({ signal }) =>
            request(api.GET('/api/v1/api-clients', { signal })),
    });

/**
 * A new client; the answer holds its secret, shown this once. expiresAt: a
 * moment with Z or an offset (the API takes no local times).
 */
export const createApiClientMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...apiClientKeys.all, 'create'] as const,
        mutationFn: (body: ApiClientInput) =>
            request(api.POST('/api/v1/api-clients', { body })),
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: apiClientKeys.all }),
    });

export const deleteApiClientMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...apiClientKeys.all, 'delete'] as const,
        mutationFn: (id: string) =>
            request(
                api.DELETE('/api/v1/api-clients/{id}', {
                    params: { path: { id } },
                })
            ),
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: apiClientKeys.all }),
    });

/** An API client made, changed or deleted elsewhere: the list is asked again. */
export const apiClientRealtime: RealtimeRules = {
    events: {
        'api_client.changed': changedRule(
            (e) => e.apiClient,
            (_, queryClient) => refreshOf(apiClientKeys.all)(queryClient),
            refreshOf(apiClientKeys.all)
        ),
        'api_client.removed': removedRule(
            (e) => e.apiClient,
            (_, queryClient) => refreshOf(apiClientKeys.all)(queryClient),
            refreshOf(apiClientKeys.all)
        ),
    },
    keys: [apiClientKeys.all],
};
