// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSignal } from 'solid-js';
import { fireEvent, screen, waitFor } from '@solidjs/testing-library';
import { renderPage } from '@shared/testing/render-page';
import { expectNoA11yViolations } from '@shared/testing/axe';
import { SkeletonScope } from '@shared/ui/Skeleton';
import CopyValue from './CopyValue';

function clipboard(writeText: (text: string) => Promise<void>) {
    Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
    });
}

const button = (name: string) => screen.getByRole('button', { name });
const status = () => screen.getByRole('status').textContent;
const copiedIcon = () => document.querySelector('.tabler-icon-check');

/** Lets the clipboard promise settle under fake timers. */
async function settle() {
    await vi.advanceTimersByTimeAsync(0);
}

describe('CopyValue', () => {
    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
        Reflect.deleteProperty(navigator, 'clipboard');
    });

    it('copies the value; the region says "Copied", the button keeps its name', async () => {
        const writeText = vi.fn(() => Promise.resolve());
        clipboard(writeText);
        renderPage(() => (
            <CopyValue value="c1-id" label="Copy the client ID" />
        ));

        expect(screen.getByText('c1-id').tagName).toBe('CODE');
        fireEvent.click(button('Copy the client ID'));

        await waitFor(() => expect(status()).toBe('Copied'));
        expect(writeText).toHaveBeenCalledWith('c1-id');
        // One announcement: the name of the focused button does not change.
        expect(button('Copy the client ID').title).toBe('Copied');
        expect(copiedIcon()).not.toBeNull();
        await expectNoA11yViolations();
    });

    it('says "Copied" for two seconds, counted from the last copy', async () => {
        vi.useFakeTimers();
        clipboard(() => Promise.resolve());
        renderPage(() => (
            <CopyValue value="c1-id" label="Copy the client ID" />
        ));

        fireEvent.click(button('Copy the client ID'));
        await settle();
        vi.advanceTimersByTime(1500);
        fireEvent.click(button('Copy the client ID'));
        await settle();
        vi.advanceTimersByTime(1999);
        expect(status()).toBe('Copied');

        vi.advanceTimersByTime(1);
        expect(status()).toBe('');
        expect(copiedIcon()).toBeNull();
    });

    it('does not show "Copied" for a new value', async () => {
        clipboard(() => Promise.resolve());
        const [value, setValue] = createSignal('first');
        renderPage(() => <CopyValue value={value()} label="Copy the secret" />);

        fireEvent.click(button('Copy the secret'));
        await waitFor(() => expect(status()).toBe('Copied'));
        setValue('second');

        expect(status()).toBe('');
        expect(copiedIcon()).toBeNull();
    });

    it('without a clipboard, selects the value and says how to copy it', async () => {
        clipboard(() => Promise.reject(new Error('denied')));
        renderPage(() => <CopyValue value="s3cr3t" label="Copy the secret" />);

        fireEvent.click(button('Copy the secret'));

        await waitFor(() => expect(getSelection()?.toString()).toBe('s3cr3t'));
        expect(status()).toBe('Selected: copy it with Ctrl+C or ⌘C.');
    });

    it('masked: dots until shown, copies the real value, never says it', async () => {
        const writeText = vi.fn(() => Promise.resolve());
        clipboard(writeText);
        renderPage(() => (
            <CopyValue
                value="s3cr3t"
                masked
                label="Copy the secret"
                showLabel="Show the secret"
                hideLabel="Hide the secret"
            />
        ));

        expect(screen.queryByText('s3cr3t')).toBeNull();
        fireEvent.click(button('Copy the secret'));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith('s3cr3t'));
        expect(screen.queryByText('s3cr3t')).toBeNull();

        fireEvent.click(button('Show the secret'));
        expect(screen.getByText('s3cr3t')).toBeTruthy();
        expect(button('Hide the secret').getAttribute('aria-pressed')).toBe(
            'true'
        );
        expect(
            document.querySelector('[aria-label*="s3cr3t"], [title*="s3cr3t"]')
        ).toBeNull();
        expect(status()).not.toContain('s3cr3t');
        await expectNoA11yViolations();
    });

    it('masked: without a clipboard, shows the value before it selects it', async () => {
        clipboard(() => Promise.reject(new Error('denied')));
        renderPage(() => (
            <CopyValue value="s3cr3t" masked label="Copy the secret" />
        ));

        fireEvent.click(button('Copy the secret'));

        await waitFor(() => expect(getSelection()?.toString()).toBe('s3cr3t'));
    });

    it('masked: revealed shows a new value at once', () => {
        const [value, setValue] = createSignal('old');
        const [revealed, setRevealed] = createSignal(false);
        renderPage(() => (
            <CopyValue
                value={value()}
                masked
                revealed={revealed()}
                label="Copy the secret"
            />
        ));

        expect(screen.queryByText('old')).toBeNull();
        setRevealed(true);
        setValue('new');

        expect(screen.getByText('new')).toBeTruthy();
    });

    it('shows a bar and no button while its scope loads', async () => {
        renderPage(() => (
            <SkeletonScope when>
                <CopyValue value="c1-id" label="Copy the client ID" />
            </SkeletonScope>
        ));

        expect(screen.queryByText('c1-id')).toBeNull();
        expect(
            document.querySelector('.copy-value .skeleton-text')
        ).not.toBeNull();
        expect(document.querySelector('.copy-value button')).toBeNull();
        await expectNoA11yViolations();
    });
});
