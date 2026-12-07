import { describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';

// The project's own config, on text given as if it were a file (one that
// exists: the type-aware rules need it in the project). The rules
// that keep the API layer and the session apart must stay on. The paths are
// from the webapp folder, found from this file: Vitest may start elsewhere.
// (A URL, not node:path: the project's types are the browser's.)
const eslint = new ESLint({
    cwd: decodeURIComponent(new URL('../..', import.meta.url).pathname),
});

async function rulesBroken(code: string, filePath: string) {
    const [result] = await eslint.lintText(code, { filePath });
    const messages = result?.messages ?? [];
    // A file that does not parse breaks no rule: that would prove nothing.
    expect(messages.filter((m) => m.fatal)).toEqual([]);
    return messages.map((m) => m.ruleId);
}

const component = `import { api } from '@shared/api/client';
export const Notes = () => String(api.GET);
`;

const moduleSignal = `import { createSignal } from 'solid-js';
export const [open, setOpen] = createSignal(false);
`;

const bareButton = `export const Go = () => <button type="button">Go</button>;
`;

const linkAsButton = `import { A } from '@solidjs/router';
export const Go = () => <A class="btn btn-ghost" href="/">Go</A>;
`;

const devAid = `export const extra = import.meta.env.DEV ? 1 : 0;
`;

const devToolsAid = `export const extra = import.meta.env.DEV_TOOLS ? 1 : 0;
`;

const debugPrint = `export const go = () => console.log('here');
`;

const randomUuid = `export const id = () => crypto.randomUUID();
`;

describe('the lint rules', { timeout: 60_000 }, () => {
    it('stop a component that calls the API', async () => {
        expect(
            await rulesBroken(component, 'src/features/notes/NotesPage.tsx')
        ).toContain('@typescript-eslint/no-restricted-imports');
    });

    it("let the feature's api.ts call it", async () => {
        expect(
            await rulesBroken(component, 'src/features/notes/api.ts')
        ).not.toContain('@typescript-eslint/no-restricted-imports');
    });

    it('stop a signal at the top of a feature module', async () => {
        expect(
            await rulesBroken(moduleSignal, 'src/features/notes/NotesPage.tsx')
        ).toContain('no-restricted-syntax');
    });

    it('let shared code keep one (no user state there)', async () => {
        expect(
            await rulesBroken(moduleSignal, 'src/shared/api/paged-list.ts')
        ).not.toContain('no-restricted-syntax');
    });
    it('stop a bare button in a feature', async () => {
        expect(
            await rulesBroken(bareButton, 'src/features/notes/NotesPage.tsx')
        ).toContain('no-restricted-syntax');
    });

    it('stop a link drawn as a button by hand', async () => {
        for (const file of [
            'src/features/notes/NotesPage.tsx',
            'src/app/NotFound.tsx',
        ])
            expect(await rulesBroken(linkAsButton, file), file).toContain(
                'no-restricted-syntax'
            );
    });

    it('let the folders of shared/ui make the controls', async () => {
        for (const file of [
            'src/shared/ui/Button/Button.tsx',
            'src/shared/ui/forms/TextArea.tsx',
        ])
            expect(await rulesBroken(bareButton, file), file).not.toContain(
                'no-restricted-syntax'
            );
    });

    it('stop a developer aid behind DEV, in shared/ui too', async () => {
        for (const file of [
            'src/app/Router.tsx',
            'src/features/notes/NotesPage.tsx',
            'src/shared/ui/Button/Button.tsx',
        ])
            expect(await rulesBroken(devAid, file), file).toContain(
                'no-restricted-syntax'
            );
    });

    it('let it go behind DEV_TOOLS', async () => {
        expect(
            await rulesBroken(devToolsAid, 'src/app/Router.tsx')
        ).not.toContain('no-restricted-syntax');
    });

    it('stop a debug print, and let warnings and errors stay', async () => {
        expect(
            await rulesBroken(debugPrint, 'src/features/notes/api.ts')
        ).toContain('no-console');
        expect(
            await rulesBroken(
                `export const go = () => console.warn('x');\n`,
                'src/features/notes/api.ts'
            )
        ).not.toContain('no-console');
    });

    it('stop crypto.randomUUID (not in a page over plain HTTP)', async () => {
        expect(
            await rulesBroken(randomUuid, 'src/shared/api/submit.ts')
        ).toContain('no-restricted-properties');
    });
});
