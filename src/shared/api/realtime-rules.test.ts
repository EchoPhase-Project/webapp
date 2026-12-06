import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryObserver } from '@tanstack/solid-query';
import { fakeRealtimeFeed } from '@shared/testing/realtime-feed';
import {
    bindRealtimeRules,
    realtimeRule,
    type RealtimeRules,
} from './realtime-rules';

// The run's id, when the event has one under `run`.
const runIdOf = (e: { run?: unknown }) => {
    const run = e.run as { runId?: unknown } | null | undefined;
    return typeof run?.runId === 'string' ? run.runId : undefined;
};

/** Rules that write what they get under `seen`, and track `fallback` and `resync`. */
function rules() {
    const calls = { fallback: 0, resync: 0 };
    const value: RealtimeRules = {
        events: {
            'block_run.completed': realtimeRule({
                parse: runIdOf,
                apply: (runId, queryClient) =>
                    queryClient.setQueryData(['seen'], runId),
                fallback: () => calls.fallback++,
            }),
            'block_run.progress': realtimeRule({
                parse: runIdOf,
                apply: (runId, queryClient) =>
                    queryClient.setQueryData(['preview'], runId),
            }),
        },
        keys: [['seen']],
        resync: () => calls.resync++,
    };
    return { value, calls };
}

describe('bindRealtimeRules', () => {
    afterEach(() => vi.restoreAllMocks());

    it('applies a parsed event; an unknown shape warns and falls back, or is dropped', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const queryClient = new QueryClient();
        const feed = fakeRealtimeFeed();
        const { value, calls } = rules();
        bindRealtimeRules(feed.value, queryClient, [value]);

        feed.emit('block_run.completed', {
            run: { runId: 'r1', status: 'succeeded' },
        });
        expect(queryClient.getQueryData(['seen'])).toBe('r1');

        feed.emitMalformed('block_run.completed', { run: { runId: 2 } });
        expect(calls.fallback).toBe(1);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(queryClient.getQueryData(['seen'])).toBe('r1');

        // No fallback: a preview of another shape is dropped, quietly.
        feed.emitMalformed('block_run.progress', { run: { runId: 2 } });
        expect(queryClient.getQueryData(['preview'])).toBeUndefined();
        expect(warn).toHaveBeenCalledTimes(1);
    });

    it('after a reconnect, resyncs and fetches the open queries of its keys; the closed ones only go stale', async () => {
        const queryClient = new QueryClient();
        const feed = fakeRealtimeFeed();
        const { value, calls } = rules();
        bindRealtimeRules(feed.value, queryClient, [value]);
        const open = vi.fn(() => Promise.resolve(1));
        const closed = vi.fn(() => Promise.resolve(2));
        // Open: a component watches it. Closed: in the cache, watched by none.
        const watch = new QueryObserver(queryClient, {
            queryKey: ['seen', 'open'],
            queryFn: open,
        }).subscribe(() => {});
        await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(1));
        await queryClient.fetchQuery({
            queryKey: ['seen', 'closed'],
            queryFn: closed,
        });

        feed.reconnect();

        expect(calls.resync).toBe(1);
        await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
        expect(closed).toHaveBeenCalledTimes(1);
        expect(
            queryClient.getQueryState(['seen', 'closed'])?.isInvalidated
        ).toBe(true);
        watch();
    });

    it('unbinds every rule and the reconnect', () => {
        const queryClient = new QueryClient();
        const feed = fakeRealtimeFeed();
        const { value, calls } = rules();
        const stop = bindRealtimeRules(feed.value, queryClient, [value]);
        expect(feed.handlers.size).toBe(2);

        stop();
        feed.reconnect();

        expect(feed.handlers.size).toBe(0);
        expect(calls.resync).toBe(0);
    });
});
