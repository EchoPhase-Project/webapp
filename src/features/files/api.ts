import {
    infiniteQueryOptions,
    mutationOptions,
    type QueryClient,
} from '@tanstack/solid-query';
import { api, multipart, request } from '@shared/api/client';
import {
    IdempotentMeta,
    idempotencyHeader,
    type IdempotentVariables,
} from '@shared/api/idempotency';
import type { FilePurpose, StoredFile } from '@shared/api/types';
import {
    changedItemOf,
    realtimeRule,
    removedIdOf,
    type RealtimeRules,
} from '@shared/api/realtime-rules';
import {
    appendItem,
    cursorPage,
    cursorPages,
    removeItem,
} from '@shared/api/paged-list';

export { contentUrl } from '@shared/api/files';

/** A page of the list; a full page means there may be more. */
const PAGE_SIZE = 100;

export const fileKeys = {
    all: ['files'] as const,
    mine: () => [...fileKeys.all, 'mine'] as const,
};

const fileId = (file: StoredFile) => file.id;

/** The signed-in user's files, oldest first, a page at a time. */
export const filesInfiniteQuery = () =>
    infiniteQueryOptions({
        queryKey: fileKeys.mine(),
        queryFn: async ({ pageParam, signal }) =>
            cursorPage(
                await request(
                    api.GET('/api/v1/files', {
                        params: {
                            query: { cursor: pageParam, limit: PAGE_SIZE },
                        },
                        signal,
                    })
                )
            ),
        ...cursorPages,
    });

/**
 * Uploads a file; the server checks its size and what it really is. The
 * list is oldest first: the new file goes at its end, once all are shown.
 */
export const uploadFileMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...fileKeys.all, 'upload'] as const,
        meta: IdempotentMeta,
        mutationFn: (
            v: { file: File; purpose?: FilePurpose } & IdempotentVariables
        ) =>
            request<StoredFile>(
                api.POST('/api/v1/files', {
                    params: { header: idempotencyHeader(v) },
                    body: multipart({
                        File: v.file,
                        Purpose: v.purpose ?? 'Attachment',
                    }),
                })
            ),
        onSuccess: (stored) => appendItem(queryClient, fileKeys.mine(), stored),
    });

/** Deletes a file: its row leaves the list, with no request for it. */
export const deleteFileMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...fileKeys.all, 'delete'] as const,
        mutationFn: (id: string) =>
            request(
                api.DELETE('/api/v1/files/{id}', { params: { path: { id } } })
            ),
        onSuccess: (_, id) =>
            removeItem(queryClient, fileKeys.mine(), id, fileId),
    });

/**
 * A file uploaded elsewhere (another tab, a workflow) shows in the list,
 * asked again; a file deleted elsewhere leaves it, with no request.
 */
export const fileRealtime: RealtimeRules = {
    events: {
        'file.changed': realtimeRule({
            parse: (e) => changedItemOf(e.file),
            apply: (_, queryClient) =>
                void queryClient.invalidateQueries({
                    queryKey: fileKeys.mine(),
                }),
            fallback: (queryClient) =>
                void queryClient.invalidateQueries({ queryKey: fileKeys.all }),
        }),
        'file.removed': realtimeRule({
            parse: (e) => removedIdOf(e.file),
            apply: (id, queryClient) =>
                removeItem(queryClient, fileKeys.mine(), id, fileId),
            fallback: (queryClient) =>
                void queryClient.invalidateQueries({ queryKey: fileKeys.all }),
        }),
    },
    keys: [fileKeys.all],
};
