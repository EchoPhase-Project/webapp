// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { fakeApi, json, signedIn } from '@shared/testing/fake-api';
import { renderPage } from '@shared/testing/render-page';
import { expectNoA11yViolations } from '@shared/testing/axe';
import NotesPage from './NotesPage';
import QuickNoteButton from './QuickNoteButton';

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

describe('QuickNoteButton', () => {
    afterEach(() => {
        sessionStorage.clear();
    });

    it('asks an open notes list again once after a save', async () => {
        let notes = [note('n1', 'Groceries')];
        const api = fakeApi({
            ...signedIn,
            'GET /api/v1/notes': () =>
                json(200, { data: notes, nextCursor: null }),
            'POST /api/v1/notes': () => {
                notes = [note('n2', 'Idea'), ...notes];
                return json(201, notes[0]);
            },
        });

        renderPage(() => (
            <>
                <QuickNoteButton />
                <NotesPage />
            </>
        ));
        await screen.findByText('Groceries');
        // The top bar's button comes first; the page has its own.
        fireEvent.click(screen.getAllByRole('button', { name: 'New note' })[0]);
        fireEvent.input(screen.getByLabelText('Title (optional)'), {
            target: { value: 'Idea' },
        });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Idea')).toBeTruthy();
        expect(api.calls('POST /api/v1/notes')).toHaveLength(1);
        expect(api.calls('GET /api/v1/notes')).toHaveLength(2);
    });

    it('saves again with the same Idempotency-Key after a lost answer', async () => {
        let lost = true;
        const api = fakeApi({
            ...signedIn,
            'GET /api/v1/notes': () =>
                json(200, { data: [], nextCursor: null }),
            'POST /api/v1/notes': () => {
                if (lost) {
                    lost = false;
                    throw new TypeError('Failed to fetch');
                }
                return json(201, note('n2', 'Idea'));
            },
        });

        renderPage(() => <QuickNoteButton />);
        fireEvent.click(
            await screen.findByRole('button', { name: 'New note' })
        );
        fireEvent.input(screen.getByLabelText('Title (optional)'), {
            target: { value: 'Idea' },
        });
        const save = screen.getByRole('button', { name: 'Save' });
        fireEvent.click(save);
        await waitFor(() =>
            expect(api.calls('POST /api/v1/notes')).toHaveLength(1)
        );
        await waitFor(() => expect(save.hasAttribute('disabled')).toBe(false));
        fireEvent.click(save);
        await waitFor(() =>
            expect(api.calls('POST /api/v1/notes')).toHaveLength(2)
        );

        const [first, second] = api.calls('POST /api/v1/notes');
        const key = first.headers.get('Idempotency-Key');
        expect(key).toMatch(/^[0-9a-f-]{36}$/);
        expect(second.headers.get('Idempotency-Key')).toBe(key);
        // The key goes in the header only, not in the note.
        expect(await second.clone().json()).not.toHaveProperty(
            'idempotencyKey'
        );
        await expectNoA11yViolations();
    });

    it('sends no request of its own without a user', async () => {
        const api = fakeApi({
            'GET /api/v1/auth/me': () => json(401),
        });

        renderPage(() => <QuickNoteButton />);
        await waitFor(() =>
            expect(api.calls('GET /api/v1/auth/me')).toHaveLength(1)
        );
        fireEvent.click(screen.getByRole('button', { name: 'New note' }));
        await new Promise((r) => setTimeout(r, 20));

        const others = api.requests.filter(
            (r) => !new URL(r.url).pathname.startsWith('/api/v1/auth/')
        );
        expect(others).toHaveLength(0);
    });
});
