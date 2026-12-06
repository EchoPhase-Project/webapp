// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { QueryClient } from '@tanstack/solid-query';
import { bindRealtimeRules } from '@shared/api/realtime-rules';
import { fakeRealtimeFeed } from '@shared/testing/realtime-feed';
import { fileKeys } from '@features/files/api';
import { sessionKeys } from '@features/sessions/api';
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
});
