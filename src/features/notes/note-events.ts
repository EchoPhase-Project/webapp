type Event = { [key: string]: unknown };

/**
 * The kind of notification a `notification.created` event carries, when it
 * says one; undefined otherwise. Realtime events are not in the API
 * contract: nothing else checks them.
 */
export function notificationKindOf(event: Event): string | undefined {
    const n = event.notification;
    if (typeof n !== 'object' || n === null) return undefined;
    const kind = (n as { kind?: unknown }).kind;
    return typeof kind === 'string' ? kind : undefined;
}
