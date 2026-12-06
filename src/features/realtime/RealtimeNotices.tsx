import { createSignal, For } from 'solid-js';
import { IconX } from '@shared/ui/icons';
import { useRealtimeEvent } from './realtime-provider';
import type {
    DiscordGatewayFailure,
    ReauthConnection,
} from '@shared/api/types';
import { useI18n } from '@shared/i18n/i18n-context';
import Button from '@shared/ui/Button';
import Card from '@shared/ui/Card';
import './notices.scss';

interface Notice {
    id: number;
    title: string;
    text: string;
}

const MaxNotices = 5;

// A text field of an event's data, by the contract's name (a renamed field
// fails the compiler); '' when the event does not have it.
const textOf = <T,>(data: unknown, key: keyof T & string): string => {
    if (typeof data !== 'object' || data === null) return '';
    const value = (data as Record<string, unknown>)[key];
    return typeof value === 'string' ? value : '';
};

/**
 * Things the server tells the user while they are on the site: a connection
 * whose token was rejected, a Discord gateway that stopped. Dismissable;
 * the newest few are kept.
 */
export default function RealtimeNotices() {
    const i18n = useI18n();
    const [notices, setNotices] = createSignal<Notice[]>([]);
    let nextId = 0;

    const add = (title: string, text: string) =>
        setNotices((list) =>
            [...list, { id: nextId++, title, text }].slice(-MaxNotices)
        );
    const dismiss = (id: number) =>
        setNotices((list) => list.filter((n) => n.id !== id));

    useRealtimeEvent('connection.reauth_required', (event) => {
        add(
            i18n.t('notice.reauth.title', 'Connection needs attention'),
            i18n.t('notice.reauth.body', 'Reconnect {provider} "{name}".', {
                provider: textOf<ReauthConnection>(
                    event.connection,
                    'provider'
                ),
                name: textOf<ReauthConnection>(event.connection, 'name'),
            })
        );
    });

    useRealtimeEvent('discord_gateway.failed', (event) => {
        add(
            i18n.t(
                'notice.discord.heading',
                'Discord gateway stopped ({connection})',
                {
                    connection: textOf<DiscordGatewayFailure>(
                        event.gateway,
                        'connection'
                    ),
                }
            ),
            textOf<DiscordGatewayFailure>(event.gateway, 'message')
        );
    });

    return (
        // Always there, empty when there is nothing: a live region that
        // comes with its first message is not announced.
        <div class="notices" role="status" aria-live="polite">
            <For each={notices()}>
                {(notice) => (
                    <Card class="notice">
                        <div class="notice-body">
                            <strong>{notice.title}</strong>
                            <p>{notice.text}</p>
                        </div>
                        <Button
                            variant="icon"
                            aria-label={i18n.t('notice.dismiss', 'Dismiss')}
                            onClick={() => dismiss(notice.id)}
                        >
                            <IconX />
                        </Button>
                    </Card>
                )}
            </For>
        </div>
    );
}
