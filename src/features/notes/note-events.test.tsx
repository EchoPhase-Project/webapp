// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor } from '@solidjs/testing-library';
import { sessionClient } from '@shared/api/session-provider';
import { fakeApi, json, signedIn } from '@shared/testing/fake-api';
import { renderPage } from '@shared/testing/render-page';
import { bindRealtimeRules } from '@shared/api/realtime-rules';
import type { AppNotification } from '@shared/api/types';
import {
    fakeRealtimeFeed,
    malformedEvent,
    realtimeEvent,
} from '@shared/testing/realtime-feed';
import { noteRealtime } from './api';
import { notificationKindOf } from './note-events';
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

/** A notification of a kind, as the server sends it. */
const notification = (kind: string): AppNotification => ({
    id: 'a1',
    kind,
    title: 'Shared with you',
    body: '',
    link: null,
    params: {},
    read: false,
    createdAt: '2026-10-25T10:00:00Z',
});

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

describe('notificationKindOf', () => {
    it('reads a string kind, and nothing else', () => {
        const kindOf = (fields: Record<string, unknown>) =>
            notificationKindOf(malformedEvent('notification.created', fields));
        expect(
            notificationKindOf(
                realtimeEvent('notification.created', {
                    notification: notification('note_shared'),
                })
            )
        ).toBe('note_shared');
        expect(kindOf({ notification: { kind: 3 } })).toBeUndefined();
        expect(kindOf({ notification: null })).toBeUndefined();
        expect(kindOf({})).toBeUndefined();
    });
});

describe('noteRealtime', () => {
    afterEach(() => {
        sessionStorage.clear();
    });

    it('asks an open notes list again once when a note is shared', async () => {
        const { emit, share, lists } = await openList();

        share();
        emit('notification.created', {
            notification: notification('note_shared'),
        });

        expect(await screen.findByText('Plan')).toBeTruthy();
        expect(lists()).toBe(2);
    });

    it('leaves the list alone for another kind of notification', async () => {
        const { emit, lists } = await openList();

        emit('notification.created', {
            notification: notification('run_failed'),
        });

        await new Promise((r) => setTimeout(r, 20));
        expect(lists()).toBe(1);
    });

    it('asks again for an event of an unknown shape', async () => {
        const { emitMalformed, lists } = await openList();

        emitMalformed('notification.created', { note: 'renamed' });

        await waitFor(() => expect(lists()).toBe(2));
    });
});
