import type { IncomingEvent } from '@shared/api/realtime-rules';

/**
 * The kind of notification a `notification.created` event carries, when it
 * says one; undefined otherwise.
 */
export function notificationKindOf(
    event: IncomingEvent<'notification.created'>
): string | undefined {
    const n = event.notification;
    if (typeof n !== 'object' || n === null) return undefined;
    const kind = (n as { kind?: unknown }).kind;
    return typeof kind === 'string' ? kind : undefined;
}
