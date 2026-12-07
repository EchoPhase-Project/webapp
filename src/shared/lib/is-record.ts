/** A plain object (not null, not an array): a JSON object to read fields of. */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
