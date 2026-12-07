// @vitest-environment jsdom
import { createSignal, For } from 'solid-js';
import { describe, expect, it } from 'vitest';
import { fireEvent, screen } from '@solidjs/testing-library';
import { expectNoA11yViolations } from '@shared/testing/axe';
import { renderPage } from '@shared/testing/render-page';
import Paginated, { createLocalPages, paginatedItem, type PageMode } from '.';

const named = (count: number, prefix = 'item') =>
    Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`);

function renderLocal(options: { mode?: PageMode; count?: number } = {}) {
    const [items, setItems] = createSignal(named(options.count ?? 7));
    const [q, setQ] = createSignal('');
    renderPage(() => {
        const list = createLocalPages(
            () => items().filter((i) => i.includes(q())),
            { pageSize: 3, key: q }
        );
        return (
            <Paginated list={list} mode={options.mode} empty="Nothing yet.">
                {(shown) => (
                    <ul>
                        <For each={shown()}>
                            {(item) => (
                                <li {...paginatedItem}>
                                    <a href={`#${item}`}>{item}</a>
                                </li>
                            )}
                        </For>
                    </ul>
                )}
            </Paginated>
        );
    });
    const shown = () =>
        screen.queryAllByRole('link').map((a) => a.textContent ?? '');
    return { setItems, setQ, shown };
}

describe('createLocalPages', () => {
    it('mode more: the first page, then a page more each time, the focus on the first new one', async () => {
        const { shown } = renderLocal();

        expect(shown()).toEqual(['item1', 'item2', 'item3']);
        fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
        expect(shown()).toHaveLength(6);
        expect(document.activeElement?.textContent).toBe('item4');
        fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

        expect(shown()).toHaveLength(7);
        expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
        expect(
            document.querySelector('.paginated > [role=status]')?.textContent
        ).toBe('Loaded 1 more. No more.');
        await expectNoA11yViolations();
    });

    it('mode pages: one page at a time, Previous and Next', () => {
        const { shown } = renderLocal({ mode: 'pages' });

        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(shown()).toEqual(['item4', 'item5', 'item6']);
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(shown()).toEqual(['item7']);
        expect(
            document.querySelector('.paginated > [role=status]')?.textContent
        ).toBe('Page 3 of 3');
        fireEvent.click(screen.getByRole('button', { name: 'Previous' }));

        expect(shown()).toEqual(['item4', 'item5', 'item6']);
    });

    it('mode pages: says "Page 1 of 3", and goes to a page chosen', async () => {
        const { shown, setItems } = renderLocal({ mode: 'pages' });
        const choice = screen.getByLabelText<HTMLSelectElement>('Go to page');
        expect(choice.selectedOptions[0].textContent).toBe('Page 1 of 3');

        fireEvent.change(choice, { target: { value: '3' } });

        expect(shown()).toEqual(['item7']);
        expect(document.activeElement?.textContent).toBe('item7');
        expect(
            document.querySelector('.paginated > [role=status]')?.textContent
        ).toBe('Page 3 of 3');
        expect(choice.selectedOptions[0].textContent).toBe('Page 3 of 3');
        // Back to the first, past the page between: no request, no wait.
        fireEvent.change(choice, { target: { value: '1' } });
        expect(shown()).toEqual(['item1', 'item2', 'item3']);
        // The count follows the items.
        setItems(named(13));
        expect(choice.options).toHaveLength(5);
        await expectNoA11yViolations();
    });

    it('keeps the page when an item goes, and moves back when its page is gone', () => {
        const { setItems, shown } = renderLocal({ mode: 'pages' });
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        expect(shown()).toEqual(['item7']);

        setItems(named(6));

        expect(shown()).toEqual(['item4', 'item5', 'item6']);
        setItems(named(6).filter((i) => i !== 'item5'));
        expect(shown()).toEqual(['item4', 'item6']);
    });

    it('stays on the page it moved back to when the gone page comes back', () => {
        const { setItems, shown } = renderLocal({ mode: 'pages' });
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        setItems(named(6));
        expect(shown()).toEqual(['item4', 'item5', 'item6']);

        setItems(named(7));

        expect(shown()).toEqual(['item4', 'item5', 'item6']);
    });

    it('mode more: pages that come back wait for "Show more"', () => {
        const { setItems, shown } = renderLocal();
        fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
        fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
        expect(shown()).toHaveLength(7);
        setItems(named(3));
        expect(shown()).toHaveLength(3);

        setItems(named(7));

        expect(shown()).toHaveLength(3);
        expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
    });

    it('starts on the first page for another search', () => {
        const { setQ, shown } = renderLocal({ count: 12 });
        fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
        expect(shown()).toHaveLength(6);

        setQ('1');

        // item1, item10, item11, item12: one page of three, and more.
        expect(shown()).toEqual(['item1', 'item10', 'item11']);
    });

    it('says the empty text for no items', () => {
        renderLocal({ count: 0 });

        expect(screen.getByText('Nothing yet.')).toBeTruthy();
    });
});
