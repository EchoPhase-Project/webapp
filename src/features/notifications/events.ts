import type { IncomingEvent } from '@shared/api/realtime-rules';
import type { AppNotification } from '@shared/api/types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The notification a `notification.created` event carries, when it has the
 * shape the bell shows; undefined otherwise. The contract names the fields;
 * the values are checked here, as an older server can send anything.
 */
export function notificationOf(
    event: IncomingEvent<'notification.created'>
): AppNotification | undefined {
    const n = event.notification;
    if (!isRecord(n)) return undefined;
    const { id, kind, title, body, createdAt, read, link, params } = n;
    if (
        typeof id !== 'string' ||
        typeof kind !== 'string' ||
        typeof title !== 'string' ||
        typeof body !== 'string' ||
        typeof createdAt !== 'string' ||
        typeof read !== 'boolean'
    )
        return undefined;
    if (link != null && typeof link !== 'string') return undefined;
    if (!isTexts(params)) return undefined;
    return {
        id,
        kind,
        title,
        body,
        createdAt,
        read,
        link: link ?? null,
        params,
    };
}

const isTexts = (value: unknown): value is Record<string, string> =>
    isRecord(value) && Object.values(value).every((v) => typeof v === 'string');
