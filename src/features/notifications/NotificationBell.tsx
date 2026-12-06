import { createSignal, createUniqueId, For, onCleanup, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { useInfiniteQuery } from '@tanstack/solid-query';
import { createPagedList } from '@shared/api/paged-list';
import { IconBell } from '@shared/ui/icons';
import { useAuth } from '@shared/api/auth';
import { SignedIn } from '@shared/api/auth-guards';
import { createSubmit } from '@shared/api/submit';
import type { AppNotification } from '@shared/api/types';
import { useDateFormat } from '@shared/lib/date-format';
import { useLocalizer } from '@shared/i18n/i18n-context';
import Button from '@shared/ui/Button';
import ErrorSummary from '@shared/ui/forms/ErrorSummary';
import HeaderButton from '@shared/ui/HeaderButton';
import Popover from '@shared/ui/Popover';
import Paginated, { paginatedItem } from '@shared/ui/Paginated';
import RemoveButton from '@shared/ui/RemoveButton';
import {
    deleteNotificationMutation,
    inboxInfiniteQuery,
    markAllNotificationsReadMutation,
    markNotificationReadMutation,
    unreadOf,
} from './api';
import { notificationOf } from './events';
import { wordingOf } from './wording';
import './notifications.scss';

/** What the bell needs of the realtime gateway (the app passes it). */
export interface NotificationFeed {
    subscribe: (
        type: string,
        handler: (event: { [key: string]: unknown }) => void
    ) => () => void;
}

/**
 * The top bar's bell: the inbox, kept current by notificationRealtime (new
 * notifications merged in live, the inbox asked again after a reconnect),
 * with the unread count on the bell and each new one announced.
 */
export default function NotificationBell(props: { feed: NotificationFeed }) {
    const t = useLocalizer('notifications');
    const { isAuthenticated } = useAuth();
    const date = useDateFormat();
    const navigate = useNavigate();
    // Outside the guards: asked only while someone is signed in. The list a
    // page at a time ("Show older"); the unread count from its first page.
    const inbox = createPagedList(() => inboxInfiniteQuery(isAuthenticated()));
    // The same query (no second request): its first page has the count.
    const counted = useInfiniteQuery(() =>
        inboxInfiniteQuery(isAuthenticated())
    );
    const unread = () => unreadOf(counted.data);
    // The actions' failures show in the panel.
    const acting = createSubmit();
    const markRead = acting.mutation(markNotificationReadMutation);
    const markAllRead = acting.mutation(markAllNotificationsReadMutation);
    const deleteOne = acting.mutation(deleteNotificationMutation);
    const [open, setOpen] = createSignal(false);
    const [announcement, setAnnouncement] = createSignal('');
    // The panel is a region, not a menu: the bell says it opens it with
    // aria-expanded and aria-controls (aria-haspopup would promise a menu).
    const panelId = createUniqueId();
    let bell: HTMLButtonElement | undefined;

    // A UI reaction only: the cache change (the notification merged into the
    // inbox, the inbox asked again after a reconnect) is notificationRealtime.
    const onCreated = (event: { [key: string]: unknown }) => {
        const n = notificationOf(event);
        if (n) setAnnouncement(wordingOf(n, t).title);
    };
    // The feed is the app's one gateway: subscribed once, for the bell's life.
    // eslint-disable-next-line solid/reactivity
    onCleanup(props.feed.subscribe('notification.created', onCreated));

    function openItem(n: AppNotification) {
        if (!n.read) void markRead.run(n.id);
        if (n.link) {
            setOpen(false);
            navigate(n.link);
        }
    }

    const label = () =>
        unread() > 0
            ? t('bell_unread', 'Notifications ({count} unread)', {
                  count: unread(),
              })
            : t('bell', 'Notifications');

    return (
        <SignedIn>
            <div class="notifications">
                <HeaderButton
                    ref={bell}
                    label={label()}
                    aria-expanded={open()}
                    aria-controls={panelId}
                    onClick={() => setOpen((v) => !v)}
                >
                    <IconBell />
                    <Show when={unread() > 0}>
                        <span class="header-dot" aria-hidden="true" />
                    </Show>
                </HeaderButton>

                <span class="visually-hidden" aria-live="polite">
                    {announcement()}
                </span>

                {/* Under the bell, at its end edge. A press elsewhere and
                    Escape close it (light dismiss). */}
                <Popover
                    open={open()}
                    onClose={() => setOpen(false)}
                    anchor={() => bell}
                    align="end"
                    gap={8}
                    id={panelId}
                    class="notifications-panel card"
                    role="region"
                    label={t('bell', 'Notifications')}
                >
                    <div class="notifications-head">
                        <h2>
                            {t('bell', 'Notifications')}
                            <Show when={unread() > 0}>
                                <span class="notifications-count">
                                    {t('unread_count', '{count} new', {
                                        count: unread(),
                                    })}
                                </span>
                            </Show>
                        </h2>
                        <Show when={unread() > 0}>
                            <Button
                                variant="ghost"
                                busy={acting.busy()}
                                onClick={() => void markAllRead.run()}
                            >
                                {t('read_all', 'Mark all read')}
                            </Button>
                        </Show>
                    </div>
                    <ErrorSummary errors={acting.errors()} />
                    <Paginated
                        list={inbox}
                        moreLabel={t('older', 'Show older')}
                        empty={
                            <span class="notifications-empty">
                                {t('empty', 'Nothing new.')}
                            </span>
                        }
                    >
                        {(items) => (
                            <ul class="notifications-list">
                                <For each={items()}>
                                    {(n) => {
                                        const words = () => wordingOf(n, t);
                                        return (
                                            <li
                                                classList={{ unread: !n.read }}
                                                {...paginatedItem}
                                            >
                                                {/* eslint-disable-next-line no-restricted-syntax -- an item of the list that opens what it is about, not an action button */}
                                                <button
                                                    type="button"
                                                    class="notification-item"
                                                    onClick={() =>
                                                        void openItem(n)
                                                    }
                                                >
                                                    <span class="notification-title">
                                                        {words().title}
                                                    </span>
                                                    <Show when={words().body}>
                                                        <span class="notification-body">
                                                            {words().body}
                                                        </span>
                                                    </Show>
                                                    <span class="notification-time muted">
                                                        {date(n.createdAt)}
                                                    </span>
                                                </button>
                                                <RemoveButton
                                                    label={t(
                                                        'delete',
                                                        'Delete notification'
                                                    )}
                                                    disabled={acting.busy()}
                                                    onClick={() =>
                                                        void deleteOne.run(n.id)
                                                    }
                                                />
                                            </li>
                                        );
                                    }}
                                </For>
                            </ul>
                        )}
                    </Paginated>
                </Popover>
            </div>
        </SignedIn>
    );
}
