import { createEffect, createSignal, on, onCleanup, Show } from 'solid-js';
import { useLocalizer } from '@shared/i18n/i18n-context';
import Button from '@shared/ui/Button';
import Card from '@shared/ui/Card';
import CopyValue from '@shared/ui/CopyValue';

/** A client just made: its id, and its secret, which is shown this once. */
export interface CreatedClient {
    id: string;
    secret: string;
}

/**
 * A new client's id and secret, each with a copy button. Rendered all the
 * time: its live region must be on the page before the message comes. The
 * region says only that the client is there; the secret itself is plain
 * text outside it, read when the user moves to it, never read out at once.
 * A second client while the notice shows empties the region first, so the
 * same message is announced again.
 */
export default function SecretNotice(props: {
    created: CreatedClient | null;
    onDismiss: () => void;
}) {
    const t = useLocalizer('api-clients');
    const [announced, setAnnounced] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => clearTimeout(timer));
    createEffect(
        on(
            () => props.created?.id,
            (id) => {
                clearTimeout(timer);
                setAnnounced(false);
                if (id !== undefined)
                    timer = setTimeout(() => setAnnounced(true), 100);
            }
        )
    );

    return (
        <>
            <span class="visually-hidden" role="status">
                {announced()
                    ? t(
                          'secret_created',
                          'Client created. Copy the secret now: it is shown only once.'
                      )
                    : ''}
            </span>
            <Show when={props.created}>
                {(created) => (
                    <Card class="secret-notice">
                        <p>{t('client_id', 'Client ID:')}</p>
                        <CopyValue
                            value={created().id}
                            label={t('copy_id', 'Copy the client ID')}
                        />
                        <p>
                            {t('secret', 'Secret (shown once, copy it now):')}
                        </p>
                        <CopyValue
                            value={created().secret}
                            label={t('copy_secret', 'Copy the secret')}
                        />
                        <div class="actions-row">
                            <Button
                                variant="ghost"
                                onClick={() => props.onDismiss()}
                            >
                                {t('ui.done', 'Done')}
                            </Button>
                        </div>
                    </Card>
                )}
            </Show>
        </>
    );
}
