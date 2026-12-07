// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/solid-query';
import { bindRealtimeRules } from '@shared/api/realtime-rules';
import { fakeRealtimeFeed } from '@shared/testing/realtime-feed';
import { apiClientKeys } from '@features/api-clients/api';
import { fileKeys } from '@features/files/api';
import { noteKeys } from '@features/notes/api';
import { notificationKeys } from '@features/notifications/api';
import { connectionKeys } from '@features/packages/api/connections';
import { packageKeys } from '@features/packages/api/packages';
import { workflowKeys } from '@features/packages/api/workflows';
import { sessionKeys } from '@features/sessions/api';
import { authKeys } from '@shared/api/auth-keys';
import { realtimeRules } from './realtime-rules';

// The generated contract: the event types the server sends.
const schema = Object.values(
    import.meta.glob<string>('/src/shared/api/schema.d.ts', {
        query: '?raw',
        import: 'default',
        eager: true,
    })
)[0];

const contractTypes = [
    ...new Set(
        [...schema.matchAll(/type: '([a-z_]+\.(?:changed|removed))';/g)].map(
            (m) => m[1]
        )
    ),
];

describe('realtimeRules', () => {
    it('has a rule for every change event of the contract', () => {
        const ruled = new Set(
            realtimeRules.flatMap((r) => Object.keys(r.events))
        );
        expect(contractTypes).toContain('note.changed');
        expect(contractTypes.filter((type) => !ruled.has(type))).toEqual([]);
    });

    it('drops a deleted file or an ended session from its list, with no request', () => {
        const queryClient = new QueryClient();
        const feed = fakeRealtimeFeed();
        bindRealtimeRules(feed.value, queryClient, realtimeRules);
        const pageOf = (ids: string[]) => ({
            pages: [{ items: ids.map((id) => ({ id })), next: null }],
            pageParams: [null],
        });
        queryClient.setQueryData(fileKeys.mine(), pageOf(['f1', 'f2']));
        queryClient.setQueryData(sessionKeys.mine(), pageOf(['s1', 's2']));

        feed.emit('file.removed', { file: { id: 'f1' } });
        feed.emit('session.removed', { session: { id: 's2' } });

        const ids = (key: readonly unknown[]) =>
            queryClient
                .getQueryData<ReturnType<typeof pageOf>>(key)
                ?.pages.flatMap((p) => p.items.map((i) => i.id));
        expect(ids(fileKeys.mine())).toEqual(['f2']);
        expect(ids(sessionKeys.mine())).toEqual(['s1']);
    });

    /** The rules bound to a fresh cache, with what each key holds. */
    function bound(held: [readonly unknown[], unknown][] = []) {
        const queryClient = new QueryClient();
        const feed = fakeRealtimeFeed();
        bindRealtimeRules(feed.value, queryClient, realtimeRules);
        for (const [key, data] of held) queryClient.setQueryData(key, data);
        const stale = (key: readonly unknown[]) =>
            queryClient.getQueryState(key)?.isInvalidated ?? false;
        return { queryClient, feed, stale };
    }

    it.each([
        [
            'connection.changed',
            { connection: { id: 'c1', stamp: null } },
            connectionKeys.mine(),
        ],
        [
            'connection.removed',
            { connection: { id: 'c1' } },
            connectionKeys.mine(),
        ],
        [
            'api_client.changed',
            { apiClient: { id: 'a1', stamp: null } },
            apiClientKeys.mine(),
        ],
        [
            'api_client.removed',
            { apiClient: { id: 'a1' } },
            apiClientKeys.mine(),
        ],
        ['user.changed', { user: { id: 'u1', stamp: null } }, authKeys.me()],
        [
            'notification.changed',
            { notification: { id: 'n1', stamp: null } },
            notificationKeys.inbox(),
        ],
        [
            'notification.removed',
            { notification: { id: 'n1' } },
            notificationKeys.inbox(),
        ],
        ['file.changed', { file: { id: 'f1', stamp: null } }, fileKeys.mine()],
        [
            'session.changed',
            { session: { id: 's1', stamp: null } },
            sessionKeys.mine(),
        ],
    ] as const)('%s loads %j again', (type, fields, key) => {
        const { feed, stale } = bound([[key, {}]]);

        feed.emit(type, fields as never);

        expect(stale(key)).toBe(true);
    });

    it.each([
        ['note.changed', 'note', noteKeys.detail('x1'), noteKeys.lists()],
        [
            'package.changed',
            'package',
            packageKeys.detail('x1'),
            packageKeys.mine(),
        ],
        [
            'workflow.changed',
            'workflow',
            workflowKeys.detail('x1'),
            packageKeys.mine(),
        ],
    ] as const)(
        '%s skips a change held at its stamp, and loads another (and one without a stamp)',
        (type, noun, detail, list) => {
            const held = (): [readonly unknown[], unknown][] => [
                [detail, { id: 'x1', stamp: 's1' }],
                [list, {}],
            ];
            const event = (stamp: string | null) =>
                ({ [noun]: { id: 'x1', stamp } }) as never;

            const same = bound(held());
            same.feed.emit(type, event('s1'));
            expect([same.stale(detail), same.stale(list)]).toEqual([
                false,
                false,
            ]);

            for (const stamp of ['s2', null]) {
                const other = bound(held());
                other.feed.emit(type, event(stamp));
                expect([other.stale(detail), other.stale(list)]).toEqual([
                    true,
                    true,
                ]);
            }
        }
    );

    it.each([
        ['note.removed', 'note', noteKeys.detail('x1')],
        ['package.removed', 'package', packageKeys.detail('x1')],
        ['workflow.removed', 'workflow', workflowKeys.detail('x1')],
    ] as const)('%s drops the details', (type, noun, detail) => {
        const { feed, queryClient } = bound([
            [detail, { id: 'x1', stamp: 's1' }],
        ]);

        feed.emit(type, { [noun]: { id: 'x1' } } as never);

        expect(queryClient.getQueryData(detail)).toBeUndefined();
    });
});
