import {
    infiniteQueryOptions,
    mutationOptions,
    skipToken,
    type InfiniteData,
    type QueryClient,
} from '@tanstack/solid-query';
import { api, request } from '@shared/api/client';
import { cursorPage, cursorPages, type Page } from '@shared/api/paged-list';
import type { AppNotification } from '@shared/api/types';
import {
    changedItemOf,
    realtimeRule,
    removedIdOf,
    type RealtimeRules,
} from '@shared/api/realtime-rules';
import { notificationOf } from './events';

/** How many notifications a page of the inbox holds. */
const INBOX_PAGE = 30;

export const notificationKeys = {
    all: ['notifications'] as const,
    inbox: () => [...notificationKeys.all, 'inbox'] as const,
};

/** A page of the inbox, with the inbox's unread count (the same on each). */
export type InboxPage = Page<AppNotification> & { unread: number };

/** The inbox in the cache: its loaded pages, the newest first. */
export type InboxData = InfiniteData<InboxPage, string | undefined>;

/** The inbox's unread count, from its first page. */
export const unreadOf = (data: { pages: InboxPage[] } | undefined) =>
    data?.pages[0]?.unread ?? 0;

/**
 * The user's notifications, the newest first, a page at a time ("Show
 * older" in the bell's panel), and the inbox's unread count. Not asked
 * for while nobody is signed in (`signedIn` false).
 */
export const inboxInfiniteQuery = (signedIn = true) =>
    infiniteQueryOptions({
        queryKey: notificationKeys.inbox(),
        queryFn: !signedIn
            ? skipToken
            : async ({ pageParam, signal }): Promise<InboxPage> => {
                  const inbox = await request(
                      api.GET('/api/v1/notifications', {
                          params: {
                              query: { limit: INBOX_PAGE, cursor: pageParam },
                          },
                          signal,
                      })
                  );
                  return { ...cursorPage(inbox), unread: inbox.unread };
              },
        ...cursorPages,
    });

/** Each page with its items changed by `change` and its unread count by `unread`. */
function mapInbox(
    data: InboxData,
    change: (items: AppNotification[]) => AppNotification[],
    unread: (count: number) => number
): InboxData {
    return {
        ...data,
        pages: data.pages.map((page) => ({
            ...page,
            items: change(page.items),
            unread: Math.max(0, unread(page.unread)),
        })),
    };
}

/**
 * The inbox with a new notification on top of its first page and one more
 * unread; as it was when it holds that id already.
 */
export function withNotification(
    data: InboxData,
    n: AppNotification
): InboxData {
    if (data.pages.some((page) => page.items.some((i) => i.id === n.id)))
        return data;
    const [first, ...rest] = data.pages;
    if (!first) return data;
    const unread = (count: number) => count + (n.read ? 0 : 1);
    return {
        ...data,
        pages: [
            {
                ...first,
                items: [n, ...first.items],
                unread: unread(first.unread),
            },
            ...rest.map((page) => ({ ...page, unread: unread(page.unread) })),
        ],
    };
}

/**
 * One notification read. Shown at once (the bell's dot should not wait for
 * the server); a failure fetches the inbox again, which puts it back.
 */
export const markNotificationReadMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...notificationKeys.all, 'read'] as const,
        mutationFn: (id: string) =>
            request(
                api.POST('/api/v1/notifications/{id}/read', {
                    params: { path: { id } },
                })
            ),
        onMutate: async (id) => {
            // A fetch out now would answer it unread and undo this.
            await queryClient.cancelQueries({
                queryKey: notificationKeys.inbox(),
            });
            queryClient.setQueryData<InboxData>(
                notificationKeys.inbox(),
                (inbox) => {
                    const n = inbox?.pages
                        .flatMap((page) => page.items)
                        .find((i) => i.id === id);
                    if (!inbox || !n || n.read) return inbox;
                    return mapInbox(
                        inbox,
                        (items) =>
                            items.map((i) =>
                                i.id === id ? { ...i, read: true } : i
                            ),
                        (count) => count - 1
                    );
                }
            );
        },
        onError: () =>
            queryClient.invalidateQueries({
                queryKey: notificationKeys.inbox(),
            }),
    });

export const markAllNotificationsReadMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...notificationKeys.all, 'read-all'] as const,
        mutationFn: () => request(api.POST('/api/v1/notifications/read')),
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
    });

export const deleteNotificationMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...notificationKeys.all, 'delete'] as const,
        mutationFn: (id: string) =>
            request(
                api.DELETE('/api/v1/notifications/{id}', {
                    params: { path: { id } },
                })
            ),
        onSuccess: () =>
            queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
    });

const refreshInbox = (queryClient: QueryClient) =>
    void queryClient.invalidateQueries({ queryKey: notificationKeys.inbox() });

/**
 * A new notification merged into the inbox from its event, with no request.
 * Before the first load there is nothing to merge into (that load has it);
 * one already there (the load and the event crossed) is not added twice. An
 * event of an unknown shape fetches the inbox; so does a reconnect.
 */
export const notificationRealtime: RealtimeRules = {
    events: {
        'notification.created': realtimeRule({
            parse: notificationOf,
            apply: (n, queryClient) => {
                const key = notificationKeys.inbox();
                const before = queryClient.getQueryData<InboxData>(key);
                if (!before) return;
                queryClient.setQueryData(key, withNotification(before, n));
            },
            fallback: (queryClient) =>
                void queryClient.invalidateQueries({
                    queryKey: notificationKeys.inbox(),
                }),
        }),
        // Read or deleted in another tab: the inbox and its unread count.
        'notification.changed': realtimeRule({
            parse: (e) => changedItemOf(e.notification),
            apply: (_, queryClient) => refreshInbox(queryClient),
            fallback: refreshInbox,
        }),
        'notification.removed': realtimeRule({
            parse: (e) => removedIdOf(e.notification),
            apply: (_, queryClient) => refreshInbox(queryClient),
            fallback: refreshInbox,
        }),
    },
    keys: [notificationKeys.inbox()],
};
