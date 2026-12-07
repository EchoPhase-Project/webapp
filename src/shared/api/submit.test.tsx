// @vitest-environment jsdom
import { createEffect, createRoot } from 'solid-js';
import { describe, expect, it, vi } from 'vitest';
import { mutationOptions, type QueryClient } from '@tanstack/solid-query';
import { withSession } from '@shared/testing/render-page';
import { ApiError } from './client';
import { FORM } from './errors';
import {
    fingerprintOf,
    IdempotentMeta,
    newIdempotencyKey,
    type IdempotentVariables,
} from './idempotency';
import { sessionClient } from './session-provider';
import { createSubmit } from './submit';

type Note = { id: string; title: string };

const noteKeys = { detail: (id: string) => ['notes', id] as const };

/** A description as a feature's api.ts has it: the cache work in onSuccess. */
const updateNoteMutation =
    (save: (v: Note) => Promise<Note>, seen: string[] = []) =>
    (queryClient: QueryClient) =>
        mutationOptions({
            mutationKey: ['notes', 'update'] as const,
            mutationFn: save,
            onSuccess: (saved) => {
                seen.push('onSuccess');
                queryClient.setQueryData(noteKeys.detail(saved.id), saved);
            },
        });

/** A form's submit and its update of notes, made as a component makes them. */
const withUpdate = (
    save: (v: Note) => Promise<Note>,
    options: { fields?: readonly string[]; seen?: string[] } = {}
) =>
    withSession(() => {
        const submit = createSubmit(options.fields);
        return {
            submit,
            update: submit.mutation(updateNoteMutation(save, options.seen)),
        };
    });

const refusal = (...items: { code: string; field?: string }[]) =>
    new ApiError(
        items.map((item) => ({ message: item.code, ...item })),
        400
    );

describe('createSubmit.mutation', () => {
    it('is busy while the mutation and onOk run, and hands the data on', async () => {
        let resolve: ((note: Note) => void) | undefined;
        const { submit, update } = withUpdate(
            () => new Promise<Note>((r) => (resolve = r))
        );
        const onOk = vi.fn(() => expect(submit.busy()).toBe(true));

        const done = update.run({ id: 'n1', title: 'x' }, onOk);
        expect(submit.busy()).toBe(true);
        await vi.waitFor(() => expect(resolve).toBeDefined()); // it is out
        resolve?.({ id: 'n1', title: 'Saved' });

        expect(await done).toBe(true);
        expect(onOk).toHaveBeenCalledWith({ id: 'n1', title: 'Saved' });
        expect(submit.busy()).toBe(false);
        expect(sessionClient().getMutationCache().getAll()).toHaveLength(1);
    });

    it('clears the errors on success', async () => {
        let fail = true;
        const { submit, update } = withUpdate((v) =>
            fail ? Promise.reject(refusal({ code: 'X' })) : Promise.resolve(v)
        );

        await update.run({ id: 'n1', title: 'x' });
        expect(submit.errors()[FORM]).toHaveLength(1);

        fail = false;
        await update.run({ id: 'n1', title: 'x' });
        expect(submit.errors()).toEqual({});
    });

    it('groups as usual when onFail returns nothing', async () => {
        const { submit, update } = withUpdate(() =>
            Promise.reject(refusal({ code: 'Conflict' }))
        );
        await update.run({ id: 'n1', title: 'x' }, undefined, () => undefined);
        expect(submit.errors()[FORM]?.[0]?.code).toBe('Conflict');
    });

    it('pending keeps the errors and only sets busy', async () => {
        const submit = withSession(() => createSubmit());
        submit.setErrors({ [FORM]: [{ code: 'X', message: 'x' }] });

        const value = await submit.pending(() => {
            expect(submit.busy()).toBe(true);
            return Promise.resolve(3);
        });

        expect(value).toBe(3);
        expect(submit.busy()).toBe(false);
        expect(submit.errors()[FORM]).toHaveLength(1);
    });

    it('runFor clears only its own errors on success', async () => {
        let fail = true;
        const { submit, update } = withUpdate((v) =>
            fail
                ? Promise.reject(refusal({ code: 'Conflict' }))
                : Promise.resolve(v)
        );

        await update.runFor('a', { id: 'a', title: 'A' });
        await update.runFor('b', { id: 'b', title: 'B' });
        expect(submit.errors('a')[FORM]).toHaveLength(1);
        expect(submit.errors()).toEqual({});

        fail = false;
        await update.runFor('a', { id: 'a', title: 'A' });
        expect(submit.errors('a')).toEqual({});
        expect(submit.errors('b')[FORM]).toHaveLength(1);
    });

    it('is no longer busy for a row after a mutation that throws', async () => {
        const { submit, update } = withUpdate(() =>
            Promise.reject(new Error('aborted'))
        );
        await expect(
            update.runFor('a', { id: 'a', title: 'A' })
        ).rejects.toThrow('aborted');
        expect(submit.busy('a')).toBe(false);
        expect(submit.busy()).toBe(false);
    });

    it('groups an ApiError by the fields, the rest under FORM', async () => {
        const { submit, update } = withUpdate(
            () =>
                Promise.reject(
                    refusal(
                        { code: 'TooLong', field: 'title' },
                        { code: 'Other', field: 'colour' },
                        { code: 'Locked' }
                    )
                ),
            { fields: ['title'] }
        );

        expect(await update.run({ id: 'n1', title: 'x' })).toBe(false);
        expect(submit.errors().title?.map((e) => e.code)).toEqual(['TooLong']);
        expect(submit.errors()[FORM]?.map((e) => e.code)).toEqual([
            'Other',
            'Locked',
        ]);
    });

    it('lets onFail replace the grouping', async () => {
        const { submit, update } = withUpdate(
            () => Promise.reject(refusal({ code: 'Conflict', field: 'title' })),
            { fields: ['title'] }
        );
        const onOk = vi.fn();

        await update.run({ id: 'n1', title: 'x' }, onOk, (errors) => ({
            [FORM]: errors.map((e) => ({ ...e, code: 'Changed' })),
        }));

        expect(submit.errors().title).toBeUndefined();
        expect(submit.errors()[FORM]?.[0]?.code).toBe('Changed');
        expect(onOk).not.toHaveBeenCalled();
    });

    it('throws what is not an ApiError: a bug is not a form error', async () => {
        const { submit, update } = withUpdate(() =>
            Promise.reject(new TypeError('a bug'))
        );

        await expect(update.run({ id: 'n1', title: 'x' })).rejects.toThrow(
            'a bug'
        );
        expect(submit.errors()).toEqual({});
        expect(submit.busy()).toBe(false);
    });

    it("runs the description's onSuccess first, then onOk", async () => {
        const seen: string[] = [];
        const { update } = withUpdate((v) => Promise.resolve(v), { seen });

        const ok = await update.run({ id: 'n1', title: 'Saved' }, (saved) => {
            seen.push('onOk');
            expect(sessionClient().getQueryData(noteKeys.detail('n1'))).toEqual(
                saved
            );
        });

        expect(ok).toBe(true);
        expect(seen).toEqual(['onSuccess', 'onOk']);
    });

    it('updates the cache the same way from any caller, without onOk', async () => {
        const save = (v: Note) => Promise.resolve(v);
        // Two places that save the same entity: a form and a row action.
        const { form, row } = withSession(() => ({
            form: createSubmit().mutation(updateNoteMutation(save)),
            row: createSubmit().mutation(updateNoteMutation(save)),
        }));

        await form.run({ id: 'n1', title: 'From the form' });
        expect(sessionClient().getQueryData(noteKeys.detail('n1'))).toEqual({
            id: 'n1',
            title: 'From the form',
        });

        await row.runFor('n1', { id: 'n1', title: 'From the row' });
        expect(sessionClient().getQueryData(noteKeys.detail('n1'))).toEqual({
            id: 'n1',
            title: 'From the row',
        });
    });

    it('shows a failure once no longer busy, so the inputs can take the focus', async () => {
        const { submit, update } = withUpdate(() =>
            Promise.reject(refusal({ code: 'X' }))
        );
        const seen: boolean[] = [];
        createRoot(() =>
            createEffect(() => {
                if (Object.keys(submit.errors()).length > 0)
                    seen.push(submit.busy());
            })
        );

        await update.run({ id: 'n1', title: 'x' });
        expect(seen).toEqual([false]);
    });

    it('runFor keeps busy and errors for each row, for parallel calls', async () => {
        const answers = new Map<string, (fail: boolean) => void>();
        const { submit, update } = withUpdate(
            (v) =>
                new Promise<Note>((resolve, reject) =>
                    answers.set(v.id, (fail) =>
                        fail
                            ? reject(refusal({ code: 'Conflict' }))
                            : resolve(v)
                    )
                )
        );

        const a = update.runFor('a', { id: 'a', title: 'A' });
        const b = update.runFor('b', { id: 'b', title: 'B' });
        expect(submit.busy('a')).toBe(true);
        expect(submit.busy('b')).toBe(true);
        await vi.waitFor(() => expect(answers.size).toBe(2)); // both are out

        answers.get('a')?.(true);
        expect(await a).toBe(false);
        expect(submit.busy('a')).toBe(false);
        expect(submit.busy('b')).toBe(true);
        expect(submit.errors('a')[FORM]?.[0]?.code).toBe('Conflict');
        expect(submit.errors('b')).toEqual({});

        answers.get('b')?.(false);
        expect(await b).toBe(true);
        expect(submit.busy()).toBe(false);
        expect(submit.errors('a')[FORM]).toHaveLength(1);
        expect(submit.errors('b')).toEqual({});
        expect(submit.errors()).toEqual({});
    });
});

describe('createSubmit with an idempotent description', () => {
    type Input = { title: string } & IdempotentVariables;

    /** A create whose answers the test picks; it records the keys sent. */
    function withCreate(answers: (() => Promise<Note>)[]) {
        const keys: (string | undefined)[] = [];
        const create = (queryClient: QueryClient) =>
            mutationOptions({
                mutationKey: ['notes', 'create'] as const,
                meta: IdempotentMeta,
                mutationFn: (v: Input) => {
                    keys.push(v.idempotencyKey);
                    return (answers.shift() ?? ok)();
                },
                onSuccess: (saved) =>
                    queryClient.setQueryData(noteKeys.detail(saved.id), saved),
            });
        const { submit, run } = withSession(() => {
            const submit = createSubmit();
            return { submit, run: submit.mutation(create) };
        });
        return { submit, run, keys };
    }

    const ok = () => Promise.resolve({ id: 'n1', title: 'x' });
    const fail =
        (status: number, code = 'X') =>
        () =>
            Promise.reject(new ApiError([{ code, message: 'x' }], status));
    const inProgress = fail(409, 'IdempotencyKeyInProgress');

    it('sends the same key again after a lost answer, a 409 in progress or a 5xx, while the values stay', async () => {
        const { run, keys } = withCreate([fail(0), inProgress, fail(503), ok]);

        for (let i = 0; i < 4; i++) await run.run({ title: 'x' });

        expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
        expect(new Set(keys).size).toBe(1);
    });

    it('takes a new key after a success, a refusal, a conflict of the action, or changed values', async () => {
        const { run, keys } = withCreate([
            ok,
            fail(400),
            fail(409),
            fail(0),
            ok,
        ]);

        await run.run({ title: 'x' }); // success
        await run.run({ title: 'x' }); // refused
        await run.run({ title: 'x' }); // the action's own 409, kept by the server
        await run.run({ title: 'x' }); // lost
        await run.run({ title: 'y' }); // changed after the lost one

        expect(new Set(keys).size).toBe(5);
    });

    it('a submit that ends does not drop the key of one that started meanwhile', async () => {
        let finishFirst: (() => void) | undefined;
        const first = () =>
            new Promise<Note>((resolve) => {
                finishFirst = () => resolve({ id: 'n1', title: 'x' });
            });
        const { run, keys } = withCreate([first, fail(0), ok]);

        const a = run.run({ title: 'x' });
        await vi.waitFor(() => expect(finishFirst).toBeDefined());
        await run.run({ title: 'y' }); // lost while the first still runs
        finishFirst?.();
        await a;
        await run.run({ title: 'y' }); // its retry

        expect(keys[2]).toBe(keys[1]);
    });

    it('keeps a key per row for runFor', async () => {
        const { run, keys } = withCreate([fail(0), fail(0), ok, ok]);

        await run.runFor('a', { title: 'x' });
        await run.runFor('b', { title: 'x' });
        await run.runFor('a', { title: 'x' });
        await run.runFor('b', { title: 'x' });

        expect(keys[0]).not.toBe(keys[1]);
        expect(keys[2]).toBe(keys[0]);
        expect(keys[3]).toBe(keys[1]);
    });

    it('sends no key for a description that is not marked', async () => {
        const seen: unknown[] = [];
        const { update } = withUpdate((v) => {
            seen.push(v);
            return Promise.resolve(v);
        });

        await update.run({ id: 'n1', title: 'x' });

        expect(seen).toEqual([{ id: 'n1', title: 'x' }]);
    });
});

describe('newIdempotencyKey', () => {
    it('uses randomUUID where the page has it', () => {
        const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e';
        const spy = vi.spyOn(crypto, 'randomUUID').mockReturnValue(uuid);
        try {
            expect(newIdempotencyKey()).toBe(uuid);
        } finally {
            spy.mockRestore();
        }
    });

    it('makes a version 4 UUID without randomUUID (a page over plain HTTP has none)', () => {
        // Kept to put back: the test takes it away, as a plain-HTTP page has none.
        // eslint-disable-next-line no-restricted-properties
        const randomUUID = crypto.randomUUID;
        Object.defineProperty(crypto, 'randomUUID', {
            value: undefined,
            configurable: true,
        });
        try {
            const key = newIdempotencyKey();
            expect(key).toMatch(
                /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
            );
            expect(newIdempotencyKey()).not.toBe(key);
        } finally {
            Object.defineProperty(crypto, 'randomUUID', {
                value: randomUUID,
                configurable: true,
            });
        }
    });
});

describe('fingerprintOf', () => {
    it('tells files apart by name, size, type and time', () => {
        const file = (name: string, text: string, modified = 1) =>
            new File([text], name, {
                type: 'text/plain',
                lastModified: modified,
            });

        expect(fingerprintOf({ file: file('a', 'x') })).toBe(
            fingerprintOf({ file: file('a', 'x') })
        );
        expect(fingerprintOf({ file: file('a', 'x') })).not.toBe(
            fingerprintOf({ file: file('b', 'x') })
        );
        expect(fingerprintOf({ file: file('a', 'x') })).not.toBe(
            fingerprintOf({ file: file('a', 'xy') })
        );
        expect(fingerprintOf({ file: file('a', 'x', 1) })).not.toBe(
            fingerprintOf({ file: file('a', 'x', 2) })
        );
    });
});
