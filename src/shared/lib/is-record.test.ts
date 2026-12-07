import { describe, expect, it } from 'vitest';
import { isRecord } from './is-record';

describe('isRecord', () => {
    it.each([
        [{}, true],
        [{ a: 1 }, true],
        [null, false],
        [[], false],
        ['x', false],
        [1, false],
        [undefined, false],
    ])('%j is a record: %s', (value, expected) => {
        expect(isRecord(value)).toBe(expected);
    });
});
