import { createEffect, createSignal, on, type Accessor } from 'solid-js';
import type { PagedList } from '@shared/api/paged-list';

/**
 * A list that is whole on the client (an API response, a workflow's
 * webhooks) as pages of `pageSize`, for Paginated: the same modes, states,
 * focus and live region as a list from the server. "Loading" the next page
 * is immediate, and nothing fails. A change of the items (one added,
 * edited, removed) keeps the pages shown; another `key` (a search, a
 * filter) starts on the first page again.
 */
export function createLocalPages<T>(
    items: Accessor<readonly T[]>,
    options: { pageSize?: number; key?: Accessor<unknown> } = {}
): PagedList<T> {
    const size = () => Math.max(1, options.pageSize ?? 20);
    // How many pages are loaded (mode more: shown; mode pages: reachable).
    const [count, setCount] = createSignal(1);
    const key = () => JSON.stringify(options.key?.() ?? null);

    createEffect(on(key, () => setCount(1), { defer: true }));

    const total = () => Math.max(1, Math.ceil(items().length / size()));
    const loadedPages = () => Math.min(count(), total());

    // Fewer pages now: so many are loaded, and pages that come back are
    // shown only after "Show more" again.
    createEffect(
        on(total, (pages) => {
            if (count() > pages) setCount(pages);
        })
    );
    const pages = (): T[][] =>
        Array.from({ length: loadedPages() }, (_, i) =>
            items().slice(i * size(), (i + 1) * size())
        ).filter((page, i) => i === 0 || page.length > 0);

    return {
        key,
        pages,
        items: () => items().slice(0, loadedPages() * size()),
        more: () => loadedPages() < total(),
        loading: () => false,
        loaded: () => true,
        error: () => null,
        fetchingMore: () => false,
        retrying: () => false,
        loadMore: () => {
            if (loadedPages() < total()) setCount(loadedPages() + 1);
        },
        retry: () => {},
        pageCount: total,
        loadTo: (page) => setCount(Math.min(total(), Math.max(1, page + 1))),
    };
}
