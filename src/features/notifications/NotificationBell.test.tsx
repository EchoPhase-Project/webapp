// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onCleanup } from 'solid-js';
import { useQueryClient } from '@tanstack/solid-query';
import { fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { fakeApi, json, signedIn } from '@shared/testing/fake-api';
import { renderPage } from '@shared/testing/render-page';
import { expectNoA11yViolations } from '@shared/testing/axe';
import {
    bindRealtimeRules,
    type RealtimeFeed,
} from '@shared/api/realtime-rules';
import { fakeRealtimeFeed } from '@shared/testing/realtime-feed';
import { notificationRealtime } from './api';
import NotificationBell from './NotificationBell';

const INBOX = 'GET /api/v1/notifications';

const item = (over: Record<string, unknown> = {}) => ({
    id: 'a1',
    kind: 'workflow',
    title: 'Build done',
    body: '',
    link: null,
    params: {},
    read: false,
    createdAt: '2026-10-25T10:00:00Z',
    ...over,
});

const feed = fakeRealtimeFeed;

/** The bell, with the inbox's realtime rules bound as Layout binds them. */
function Bell(props: { feed: RealtimeFeed }) {
    const queryClient = useQueryClient();
    // The feed is fixed for the test's life: bound once, as Layout does.
    onCleanup(
        // eslint-disable-next-line solid/reactivity
        bindRealtimeRules(props.feed, queryClient, [notificationRealtime])
    );
    return <NotificationBell feed={props.feed} />;
}

const created = (over: Record<string, unknown> = {}) => ({
    notification: item(over),
});

async function openBell(name: string) {
    fireEvent.click(await screen.findByRole('button', { name }));
}

const titles = () =>
    Array.from(document.querySelectorAll('.notification-title')).map(
        (e) => e.textContent
    );

describe('NotificationBell', () => {
    afterEach(() => {
        sessionStorage.clear();
        vi.restoreAllMocks();
    });

    it('shows the unread count, words known kinds, merges live ones in with no request', async () => {
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () =>
                json(200, {
                    data: [
                        item(),
                        item({
                            id: 'a2',
                            kind: 'storage_quota',
                            title: 'server words',
                            params: { percent: '92' },
                            read: true,
                        }),
                    ],
                    unread: 1,
                }),
        });
        const { value, emit } = feed();

        renderPage(() => <Bell feed={value} />);

        await openBell('Notifications (1 unread)');
        expect(screen.getByText('Build done')).toBeTruthy();
        expect(
            screen.getByText('Your files take 92% of your storage')
        ).toBeTruthy();

        emit('notification.created', created({ id: 'a3', title: 'Deployed' }));

        expect(
            await screen.findByText('Deployed', {
                selector: '.notification-title',
            })
        ).toBeTruthy();
        expect(
            screen.getByRole('button', { name: 'Notifications (2 unread)' })
        ).toBeTruthy();
        // Announced to screen readers.
        expect(
            document.querySelector('[aria-live="polite"]')?.textContent
        ).toBe('Deployed');
        expect(titles()[0]).toBe('Deployed');
        expect(api.calls(INBOX)).toHaveLength(1);
        await expectNoA11yViolations();
    });

    it('does not add a notification it holds already', async () => {
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () => json(200, { data: [item()], unread: 1 }),
        });
        const { value, emit } = feed();
        renderPage(() => <Bell feed={value} />);
        await openBell('Notifications (1 unread)');

        emit('notification.created', created());

        expect(titles()).toEqual(['Build done']);
        expect(
            screen.getByRole('button', { name: 'Notifications (1 unread)' })
        ).toBeTruthy();
        expect(api.calls(INBOX)).toHaveLength(1);
    });

    it('shows older ones a page at a time, and a new one on top', async () => {
        const api = fakeApi({
            ...signedIn,
            [INBOX]: (req) =>
                new URL(req.url).searchParams.get('cursor') === 'n1'
                    ? json(200, {
                          data: [
                              item({ id: 'n0', title: 'Oldest', read: true }),
                          ],
                          unread: 0,
                          nextCursor: null,
                      })
                    : json(200, {
                          data: [
                              item({ id: 'n2', title: 'Old 2', read: true }),
                              item({ id: 'n1', title: 'Old 1', read: true }),
                          ],
                          unread: 0,
                          nextCursor: 'n1',
                      }),
        });
        const { value, emit } = feed();
        renderPage(() => <Bell feed={value} />);
        await openBell('Notifications');
        await waitFor(() => expect(titles()).toEqual(['Old 2', 'Old 1']));

        fireEvent.click(screen.getByRole('button', { name: 'Show older' }));
        await waitFor(() =>
            expect(titles()).toEqual(['Old 2', 'Old 1', 'Oldest'])
        );
        expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
        emit('notification.created', created({ id: 'new', title: 'New' }));

        await waitFor(() => expect(titles()[0]).toBe('New'));
        expect(titles()).toHaveLength(4);
        expect(
            screen.getByRole('button', { name: 'Notifications (1 unread)' })
        ).toBeTruthy();
        expect(api.calls(INBOX)).toHaveLength(2);
        await expectNoA11yViolations();
    });

    it('leaves an event before the first load to that load', async () => {
        let answer: (r: Response) => void = () => {};
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () => new Promise<Response>((r) => (answer = r)),
        });
        const { value, emit } = feed();
        renderPage(() => <Bell feed={value} />);
        await waitFor(() => expect(api.calls(INBOX)).toHaveLength(1));

        emit('notification.created', created({ id: 'a3', title: 'Deployed' }));
        answer(
            json(200, {
                data: [item({ id: 'a3', title: 'Deployed' })],
                unread: 1,
            })
        );

        await openBell('Notifications (1 unread)');
        expect(titles()).toEqual(['Deployed']);
        expect(api.calls(INBOX)).toHaveLength(1);
    });

    it('fetches the inbox for an event of an unknown shape, and warns', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        let items = [item()];
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () => json(200, { data: items, unread: items.length }),
        });
        const { value, emitMalformed } = feed();
        renderPage(() => <Bell feed={value} />);
        await openBell('Notifications (1 unread)');

        items = [item({ id: 'a3', title: 'From the server' }), item()];
        emitMalformed('notification.created', {
            notification: { id: 3, heading: 'Renamed field' },
        });

        expect(await screen.findByText('From the server')).toBeTruthy();
        expect(screen.queryByText('Renamed field')).toBeNull();
        expect(api.calls(INBOX)).toHaveLength(2);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0]?.[0])).toContain(
            'notification.created'
        );
    });

    it('checks the inbox with the server after a reconnect', async () => {
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () => json(200, { data: [item()], unread: 1 }),
        });
        const { value, reconnect } = feed();
        renderPage(() => <Bell feed={value} />);
        await screen.findByRole('button', { name: 'Notifications (1 unread)' });
        expect(api.calls(INBOX)).toHaveLength(1);

        reconnect();

        await waitFor(() => expect(api.calls(INBOX)).toHaveLength(2));
    });

    it('marks one read at once, with no request for the inbox', async () => {
        let answer: (r: Response) => void = () => {};
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () => json(200, { data: [item()], unread: 1 }),
            'POST /api/v1/notifications/a1/read': () =>
                new Promise<Response>((r) => (answer = r)),
        });
        renderPage(() => <Bell feed={feed().value} />);
        await openBell('Notifications (1 unread)');

        fireEvent.click(screen.getByText('Build done'));

        expect(
            await screen.findByRole('button', { name: 'Notifications' })
        ).toBeTruthy();
        answer(json(204));
        await waitFor(() =>
            expect(
                api.calls('POST /api/v1/notifications/a1/read')
            ).toHaveLength(1)
        );
        expect(api.calls(INBOX)).toHaveLength(1);
    });

    it('puts a notification back when marking it read fails', async () => {
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () => json(200, { data: [item()], unread: 1 }),
            'POST /api/v1/notifications/a1/read': () =>
                json(500, { code: 'TestBroken', message: 'Try later.' }),
        });
        renderPage(() => <Bell feed={feed().value} />);
        await openBell('Notifications (1 unread)');

        fireEvent.click(screen.getByText('Build done'));

        expect((await screen.findByRole('alert')).textContent).toBe(
            'Try later.'
        );
        expect(
            await screen.findByRole('button', {
                name: 'Notifications (1 unread)',
            })
        ).toBeTruthy();
        expect(api.calls(INBOX)).toHaveLength(2);
    });

    it('marks all read', async () => {
        let unread = 1;
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () =>
                json(200, { data: [item({ read: unread === 0 })], unread }),
            'POST /api/v1/notifications/read': () => {
                unread = 0;
                return json(204);
            },
        });

        renderPage(() => <Bell feed={feed().value} />);
        await openBell('Notifications (1 unread)');
        fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));

        expect(
            await screen.findByRole('button', { name: 'Notifications' })
        ).toBeTruthy();
        expect(api.calls('POST /api/v1/notifications/read')).toHaveLength(1);
        expect(api.calls(INBOX)).toHaveLength(2);
    });

    it('deletes one', async () => {
        let items = [item(), item({ id: 'a2', title: 'Other', read: true })];
        const api = fakeApi({
            ...signedIn,
            [INBOX]: () =>
                json(200, {
                    data: items,
                    unread: items.filter((i) => !i.read).length,
                }),
            'DELETE /api/v1/notifications/a1': () => {
                items = items.filter((i) => i.id !== 'a1');
                return json(204);
            },
        });

        renderPage(() => <Bell feed={feed().value} />);
        await openBell('Notifications (1 unread)');
        fireEvent.click(
            screen.getAllByRole('button', { name: 'Delete notification' })[0]
        );

        await waitFor(() => expect(titles()).toEqual(['Other']));
        expect(
            screen.getByRole('button', { name: 'Notifications' })
        ).toBeTruthy();
        expect(api.calls('DELETE /api/v1/notifications/a1')).toHaveLength(1);
    });

    it('closes the panel on a press outside, on Escape, and on the bell', async () => {
        fakeApi({
            ...signedIn,
            [INBOX]: () => json(200, { data: [item()], unread: 1 }),
        });
        renderPage(() => <Bell feed={feed().value} />);
        const bell = await screen.findByRole('button', {
            name: 'Notifications (1 unread)',
        });
        const panel = () =>
            screen.queryByRole('region', { name: 'Notifications' });

        fireEvent.click(bell);
        expect(panel()).not.toBeNull();
        expect(bell.getAttribute('aria-expanded')).toBe('true');
        expect(bell.getAttribute('aria-controls')).toBe(panel()?.id);
        fireEvent.pointerDown(document.body);
        expect(panel()).toBeNull();
        expect(bell.getAttribute('aria-expanded')).toBe('false');

        fireEvent.click(bell);
        screen.getByRole('button', { name: 'Mark all read' }).focus();
        fireEvent.keyDown(document.activeElement ?? document, {
            key: 'Escape',
        });
        expect(panel()).toBeNull();
        expect(document.activeElement).toBe(bell);

        fireEvent.click(bell);
        fireEvent.pointerDown(bell);
        fireEvent.click(bell);
        expect(panel()).toBeNull();
    });

    it('opens the panel in the top layer and follows the light dismiss', async () => {
        const proto = HTMLElement.prototype as unknown as {
            showPopover?: () => void;
            hidePopover?: () => void;
        };
        const show = vi.fn<() => void>();
        proto.showPopover = show;
        proto.hidePopover = vi.fn();
        try {
            fakeApi({
                ...signedIn,
                [INBOX]: () => json(200, { data: [item()], unread: 1 }),
            });
            renderPage(() => <Bell feed={feed().value} />);
            const bell = await screen.findByRole('button', {
                name: 'Notifications (1 unread)',
            });
            fireEvent.click(bell);
            const panel = document.querySelector('.notifications-panel');
            expect(panel?.getAttribute('popover')).toBe('auto');
            expect(show.mock.contexts[0]).toBe(panel);

            const closed = new Event('toggle');
            Object.defineProperty(closed, 'newState', { value: 'closed' });
            panel?.dispatchEvent(closed);
            expect(document.querySelector('.notifications-panel')).toBeNull();
            expect(bell.getAttribute('aria-expanded')).toBe('false');
        } finally {
            delete proto.showPopover;
            delete proto.hidePopover;
        }
    });

    it('asks nothing while nobody is signed in', async () => {
        const api = fakeApi({
            'GET /api/v1/auth/me': () => json(401),
            [INBOX]: () => json(200, { data: [], unread: 0 }),
        });
        const { value, reconnect } = feed();
        renderPage(() => <Bell feed={value} />);
        await waitFor(() =>
            expect(api.calls('GET /api/v1/auth/me')).toHaveLength(1)
        );
        reconnect();
        await new Promise((r) => setTimeout(r, 20));

        expect(api.calls(INBOX)).toHaveLength(0);
        expect(screen.queryByRole('button')).toBeNull();
    });
});
