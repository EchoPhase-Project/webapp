// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

// The API layer of each feature: api.ts, or api/<entity>.ts.
const apiModules = import.meta.glob<Record<string, unknown>>(
    [
        '/src/features/*/api.ts',
        '/src/features/*/api/*.ts',
        '!/src/features/**/*.test.ts',
    ],
    { eager: true }
);

// What else an API module may export, by file: a value its descriptions
// and the components share. Keep it short; a new entry needs a reason.
const helpers: Record<string, readonly string[]> = {
    // The download address of a file (no request: an <a href>).
    '/src/features/files/api.ts': ['contentUrl'],
    // The bell merges realtime events into the inbox page.
    '/src/features/notifications/api.ts': ['withNotification', 'unreadOf'],
    // The run lists, as realtime events and a new run change them.
    '/src/features/packages/api/runs.ts': [
        'runId',
        'refreshRunLists',
        'patchRunLists',
        'patchRunProgress',
        'patchRunBlockFailed',
    ],
    // The export address (no request: an <a href download>).
    '/src/features/packages/api/workflows.ts': ['workflowExportUrl'],
};

const Description = /^\w+(Keys|Query|InfiniteQuery|Mutation|Realtime)$/;

// Every source file as text, this one left out (it names what it bans).
const sources = import.meta.glob<string>(
    [
        '/src/**/*.{ts,tsx}',
        '!/src/app/structure.test.ts',
        '!/src/shared/api/schema.d.ts',
    ],
    { query: '?raw', import: 'default', eager: true }
);

// The generated contract, for the operations that take an Idempotency-Key.
const schema = Object.values(
    import.meta.glob<string>('/src/shared/api/schema.d.ts', {
        query: '?raw',
        import: 'default',
        eager: true,
    })
)[0];

/** The paths whose POST takes an Idempotency-Key ([Idempotent] on the server). */
function idempotentPaths(): string[] {
    const paths: string[] = [];
    let path = '';
    for (const line of schema.split('\n')) {
        const named = /^ {4}'(\/api\/[^']+)': \{$/.exec(line);
        if (named) path = named[1];
        if (line.includes("'Idempotency-Key'?: string") && path)
            paths.push(path);
    }
    return paths;
}

// Every stylesheet as text.
const styles = import.meta.glob<string>('/src/**/*.scss', {
    query: '?raw',
    import: 'default',
    eager: true,
});

// Transitional code of the move to TanStack Query: gone, and stays gone.
const leftovers: [string, RegExp][] = [
    ['send(api.…)', /\bsend\(\s*api\./],
    ['ApiResult', /\bApiResult\b/],
    ['dataOr', /\bdataOr\b/],
    ['createChangeSignal', /\bcreateChangeSignal\b/],
    ['run-changes', /run-changes/],
    ['notes-changes', /notes-changes/],
    ['AuthProvider', /\bAuthProvider\b/],
];

// Static documents that the i18n context and two pages load: not API data.
const resources = new Set([
    '/src/shared/i18n/i18n-context.tsx',
    '/src/features/legal/LegalDocument.tsx',
    '/src/features/docs/DocsPage.tsx',
]);

describe('the API layer', () => {
    it('reads every server page through cursorPage, and sends the cursor as cursor', () => {
        for (const [file, text] of Object.entries(sources)) {
            if (!file.includes('/api') || file.endsWith('.test.ts')) continue;
            if (!text.includes('...cursorPages')) continue;
            expect(text, file).toMatch(/cursorPage\(/);
            expect(text, file).not.toMatch(/\b(after|After):\s*pageParam/);
        }
    });

    it('sends an Idempotency-Key with every action the server runs once per key', () => {
        const paths = idempotentPaths();
        expect(paths).toContain('/api/v1/notes');
        for (const [file, text] of Object.entries(sources)) {
            if (!file.includes('/api') || file.endsWith('.test.ts')) continue;
            for (const path of paths) {
                const at = text.indexOf(`api.POST('${path}'`);
                if (at < 0) continue;
                // The call's own lines, up to the next description.
                const call = text.slice(at, at + 400);
                expect(call, `${file}: ${path}`).toMatch(/idempotencyHeader\(/);
                const description = text.slice(
                    text.lastIndexOf('mutationOptions({', at),
                    at
                );
                expect(description, `${file}: ${path}`).toMatch(
                    /meta: IdempotentMeta/
                );
            }
        }
    });

    it('finds the API modules', () => {
        expect(Object.keys(apiModules)).toContain('/src/features/notes/api.ts');
        expect(Object.keys(apiModules)).toContain(
            '/src/features/packages/api/runs.ts'
        );
    });

    it('exports only descriptions, and the listed helpers', () => {
        for (const [file, module] of Object.entries(apiModules)) {
            const allowed = helpers[file] ?? [];
            const extra = Object.keys(module).filter(
                (name) => !Description.test(name) && !allowed.includes(name)
            );
            expect(extra, file).toEqual([]);
        }
    });

    it('keeps the helper list current', () => {
        for (const [file, names] of Object.entries(helpers))
            for (const name of names)
                expect(apiModules[file], file).toHaveProperty(name);
    });
});

describe('the source', () => {
    it('has no transitional API code', () => {
        expect(Object.keys(sources).length).toBeGreaterThan(100);
        for (const [file, source] of Object.entries(sources))
            for (const [name, pattern] of leftovers)
                expect(pattern.test(source), `${name} in ${file}`).toBe(false);
    });

    it('has no <Suspense>: data shows its load with isPending', () => {
        // A query's data would suspend the page (PageLoading/query-suspense.test.tsx).
        const users = Object.entries(sources)
            .filter(([, source]) =>
                /import\s*{[^}]*\bSuspense\b[^}]*}\s*from\s*'solid-js'/.test(
                    source
                )
            )
            .map(([file]) => file);
        expect(users).toEqual(['/src/app/PageLoading/query-suspense.test.tsx']);
    });

    it('loads the pages with lazyPage', () => {
        const pages = sources['/src/app/pages.ts'] ?? '';
        expect(pages).toContain('lazyPage(');
        expect(/\blazy\(/.test(pages)).toBe(false);
    });

    it('builds a grid of cards only with CardGrid (or Masonry)', () => {
        // The dev playground keeps its own sample grids.
        const own = Object.entries(styles)
            .filter(([, source]) => /repeat\(\s*auto-(fill|fit)/.test(source))
            .map(([file]) => file)
            .filter((file) => !file.startsWith('/src/dev/'));
        expect(own.sort()).toEqual([
            '/src/shared/ui/CardGrid/card-grid.scss',
            '/src/shared/ui/Masonry/masonry.scss',
        ]);
    });

    it('has createResource only for static documents', () => {
        const users = Object.entries(sources)
            .filter(([, source]) => /\bcreateResource\b/.test(source))
            .map(([file]) => file);
        expect(users.sort()).toEqual([...resources].sort());
    });
});
