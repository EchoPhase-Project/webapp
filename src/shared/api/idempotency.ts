// Actions the server runs once per Idempotency-Key ([Idempotent] on the
// server: a run, an upload, an import, an install, a new note). A save whose
// answer was lost (the connection dropped) can then be sent again without
// doing the action twice: the server answers the first result.

/** The variables of such an action: createSubmit fills the key. */
export interface IdempotentVariables {
    idempotencyKey?: string;
}

/**
 * The `meta` of a mutation description of such an action: createSubmit
 * gives each submit a key, and sends the same key again while the form
 * sends the same values after an answer that got lost.
 */
export const IdempotentMeta = { idempotent: true } as const;

export const isIdempotent = (options: { meta?: Record<string, unknown> }) =>
    options.meta?.idempotent === true;

/**
 * A new key: a random UUID (version 4). `randomUUID` where the page has it;
 * a page served over plain HTTP (a self-hosted server on a LAN address) is
 * not a secure context and has none, so the key is then made from
 * `getRandomValues`, which every page has.
 */
export function newIdempotencyKey(): string {
    // The one place that may call it: the check for a missing one is here.
    // eslint-disable-next-line no-restricted-properties
    return crypto.randomUUID?.() ?? uuidFromRandomValues();
}

/** A version 4 UUID: 16 random bytes with the version and variant bits set. */
function uuidFromRandomValues(): string {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The header params of a call, with the key when there is one. */
export const idempotencyHeader = ({ idempotencyKey }: IdempotentVariables) =>
    idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};

/**
 * What the values of a submit are, to tell a repeat of the same submit from
 * a changed one (which needs a new key: the server refuses one key with
 * another body). A file counts by its name, size, type and time.
 */
export const fingerprintOf = (variables: unknown): string =>
    JSON.stringify(variables, (_, value: unknown) =>
        value instanceof File
            ? {
                  file: value.name,
                  size: value.size,
                  type: value.type,
                  modified: value.lastModified,
              }
            : value instanceof Blob
              ? { blob: value.size, type: value.type }
              : value
    ) ?? '';
