import {
    createEffect,
    createSignal,
    on,
    onCleanup,
    Show,
    splitProps,
} from 'solid-js';
import { useI18n } from '@shared/i18n/i18n-context';
import { createClipboard } from '@shared/lib/clipboard';
import Button from '@shared/ui/Button';
import { IconCheck, IconCopy, IconEye, IconEyeOff } from '@shared/ui/icons';
import {
    SkeletonText,
    useSkeleton,
    type SkeletonProps,
} from '@shared/ui/Skeleton';
import './copy-value.scss';

/** How long the button shows its check, and the selection hint stays. */
const CopiedMs = 2000;
const SelectedMs = 6000;

type Done = { value: string; kind: 'copied' | 'selected' };

/**
 * A value to copy (an id, an address, a secret): the value in monospace and
 * an icon button that copies it. The value stays inside its box: one line
 * with an ellipsis where its container does not wrap (a table cell), all of
 * it where it does. After a copy the button shows a check for two seconds and
 * the live region says "Copied", never the value; the button's name stays,
 * so a screen reader hears it once. Without a clipboard (an insecure page, a
 * refusal) the value is selected and the region says how to copy it.
 * `masked` shows dots until the user shows the value; the copy is always the
 * real value.
 */
export default function CopyValue(
    props: {
        value: string;
        /** The copy button's name, such as "Copy the client ID". */
        label: string;
        /** Dots in place of the value, and a button that shows it. */
        masked?: boolean;
        /** The show button's names (masked only); "Show" and "Hide" by default. */
        showLabel?: string;
        hideLabel?: string;
        /**
         * Masked only: show the value (a secret just made). A new value, or a
         * change of this prop, shows or hides it again as this prop says.
         */
        revealed?: boolean;
        class?: string;
    } & SkeletonProps
) {
    const [own] = splitProps(props, [
        'value',
        'label',
        'masked',
        'showLabel',
        'hideLabel',
        'revealed',
        'class',
    ]);
    const { t } = useI18n();
    const loading = useSkeleton(props);
    const clipboard = createClipboard();
    const [done, setDone] = createSignal<Done | null>(null);
    // eslint-disable-next-line solid/reactivity -- the start value; the effect below follows the prop
    const [shown, setShown] = createSignal(own.revealed === true);
    createEffect(
        on(
            () => [own.value, own.revealed],
            () => setShown(own.revealed === true),
            { defer: true }
        )
    );
    let code: HTMLElement | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => clearTimeout(timer));

    // Tied to the value: a new value (another client, a re-rendered row)
    // never shows the check of the old one.
    const state = () => {
        const d = done();
        return d && d.value === own.value ? d.kind : null;
    };
    const hidden = () => own.masked === true && !shown();
    const classes = () => ['copy-value', own.class].filter(Boolean).join(' ');

    function finish(kind: Done['kind']) {
        setDone({ value: own.value, kind });
        clearTimeout(timer);
        timer = setTimeout(
            () => setDone(null),
            kind === 'copied' ? CopiedMs : SelectedMs
        );
    }

    async function copy() {
        if (await clipboard.copy(own.value)) {
            finish('copied');
            return;
        }
        // A masked value is shown first: the dots are not the value.
        setShown(true);
        const range = document.createRange();
        if (code) range.selectNodeContents(code);
        getSelection()?.removeAllRanges();
        getSelection()?.addRange(range);
        finish('selected');
    }

    return (
        <Show
            when={!loading()}
            fallback={
                <span class={classes()}>
                    <SkeletonText width="12ch" />
                </span>
            }
        >
            <span class={classes()}>
                <code
                    ref={code}
                    class="copy-value-text"
                    classList={{ 'copy-value-text--masked': hidden() }}
                >
                    {hidden() ? '•'.repeat(12) : own.value}
                </code>
                <Show when={own.masked}>
                    <Button
                        variant="icon"
                        aria-pressed={shown()}
                        aria-label={
                            shown()
                                ? (own.hideLabel ?? t('ui.hide', 'Hide'))
                                : (own.showLabel ?? t('ui.show', 'Show'))
                        }
                        title={
                            shown()
                                ? (own.hideLabel ?? t('ui.hide', 'Hide'))
                                : (own.showLabel ?? t('ui.show', 'Show'))
                        }
                        onClick={() => setShown((s) => !s)}
                    >
                        <Show when={shown()} fallback={<IconEye />}>
                            <IconEyeOff />
                        </Show>
                    </Button>
                </Show>
                <Button
                    variant="icon"
                    aria-label={own.label}
                    title={
                        state() === 'copied'
                            ? t('ui.copied', 'Copied')
                            : own.label
                    }
                    onClick={() => void copy()}
                >
                    <Show when={state() === 'copied'} fallback={<IconCopy />}>
                        <IconCheck />
                    </Show>
                </Button>
                {/* Always there: a region that comes with its message is not announced. */}
                <span class="visually-hidden" role="status">
                    {state() === 'copied'
                        ? t('ui.copied', 'Copied')
                        : state() === 'selected'
                          ? t(
                                'ui.copy_by_hand',
                                'Selected: copy it with Ctrl+C or ⌘C.'
                            )
                          : ''}
                </span>
            </span>
        </Show>
    );
}
