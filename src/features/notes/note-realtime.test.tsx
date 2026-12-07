// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@solidjs/testing-library';
import { sessionClient } from '@shared/api/session-provider';
import { fakeApi, json, signedIn } from '@shared/testing/fake-api';
import { renderPage } from '@shared/testing/render-page';
import { expectNoA11yViolations } from '@shared/testing/axe';
import { bindRealtimeRules } from '@shared/api/realtime-rules';
import { fakeRealtimeFeed } from '@shared/testing/realtime-feed';
import { noteKeys, noteRealtime } from './api';
import NotesPage from './NotesPage';

const note = (id: string, title: string) => ({
    id,
    title,
    body: '',
    pinned: false,
    remindAt: null,
    access: 'Owner',
    owner: { id: 'u1', userName: 'dusty', name: 'Dusty' },
    stamp: 's1',
    createdAt: '2026-10-25T10:00:00Z',
    updatedAt: '2026-10-25T10:00:00Z',
});

const feed = fakeRealtimeFeed;

/** An open notes page whose server list grows with `share()`. */
async function openList() {
    let notes = [note('n1', 'Groceries')];
    const api = fakeApi({
        ...signedIn,
        'GET /api/v1/notes': () => json(200, { data: notes, nextCursor: null }),
    });
    renderPage(() => <NotesPage />);
    await screen.findByText('Groceries');
    const { value, emit, emitMalformed } = feed();
    bindRealtimeRules(value, sessionClient(), [noteRealtime]);
    return {
        api,
        emit,
        emitMalformed,
        share: () => (notes = [note('n2', 'Plan'), ...notes]),
        lists: () => api.calls('GET /api/v1/notes').length,
    };
}

describe('noteRealtime', () => {
    afterEach(() => {
        sessionStorage.clear();
    });

    it('asks an open notes list again when a note changes elsewhere (a share too)', async () => {
        const { emit, share, lists } = await openList();

        share();
        emit('note.changed', { note: { id: 'n2', stamp: 's9' } });

        expect(await screen.findByText('Plan')).toBeTruthy();
        expect(lists()).toBe(2);
        await expectNoA11yViolations();
    });

    it('leaves the cache alone for a change it holds at that stamp (this tab saved it)', async () => {
        const { emit, lists } = await openList();
        sessionClient().setQueryData(
            noteKeys.detail('n1'),
            note('n1', 'Groceries')
        );

        emit('note.changed', { note: { id: 'n1', stamp: 's1' } });

        await new Promise((r) => setTimeout(r, 20));
        expect(lists()).toBe(1);
    });

    it('drops a note that is gone, and asks the list again', async () => {
        const { emit, lists } = await openList();
        sessionClient().setQueryData(
            noteKeys.detail('n1'),
            note('n1', 'Groceries')
        );

        emit('note.removed', { note: { id: 'n1' } });

        expect(
            sessionClient().getQueryData(noteKeys.detail('n1'))
        ).toBeUndefined();
        await waitFor(() => expect(lists()).toBe(2));
    });

    it('asks again for an event of an unknown shape', async () => {
        const { emitMalformed, lists } = await openList();

        emitMalformed('note.changed', { note: 'renamed' });

        await waitFor(() => expect(lists()).toBe(2));
    });
});
