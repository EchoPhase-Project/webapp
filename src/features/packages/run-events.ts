import type {
    RunBlockFailed,
    RunCompleted,
    RunProgress,
} from '@features/packages/api/runs';

type Event = { [key: string]: unknown };

const isRecord = (value: unknown): value is Event =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number | null =>
    value === null || typeof value === 'number';

/**
 * What a `block_run.completed` event says, when it has the shape the run
 * lists show; undefined otherwise. The server sends the run under `run`
 * (BlockRunEventsNotifier: `{ type, run: { runId, status, durationMs,
 * errorCount } }`); the two counts may be null, as in the API's run.
 * Realtime events are not in the API contract: nothing else checks them.
 */
export function runCompletedOf(event: Event): RunCompleted | undefined {
    const run = event.run;
    if (!isRecord(run)) return undefined;
    const { runId, status, durationMs, errorCount } = run;
    if (typeof runId !== 'string' || typeof status !== 'string')
        return undefined;
    if (!isCount(durationMs) || !isCount(errorCount)) return undefined;
    return { runId, status, durationMs, errorCount };
}

/**
 * What a `block_run.progress` event says (`{ type, run: { runId, steps,
 * blockId, blockType } }`, BlockRunProgressObserver: at most every 250 ms);
 * undefined for another shape.
 */
export function runProgressOf(event: Event): RunProgress | undefined {
    const run = event.run;
    if (!isRecord(run)) return undefined;
    const { runId, steps, blockId, blockType } = run;
    if (typeof runId !== 'string' || typeof blockType !== 'string')
        return undefined;
    if (typeof steps !== 'number' || typeof blockId !== 'number')
        return undefined;
    return { runId, steps, blockId, blockType };
}

/**
 * What a `block_run.block_failed` event says (`{ type, run: { runId,
 * blockId, errorType, message } }`); undefined for another shape.
 */
export function runBlockFailedOf(event: Event): RunBlockFailed | undefined {
    const run = event.run;
    if (!isRecord(run)) return undefined;
    const { runId, blockId, errorType, message } = run;
    if (typeof runId !== 'string' || typeof blockId !== 'number')
        return undefined;
    if (typeof errorType !== 'string' || typeof message !== 'string')
        return undefined;
    return { runId, blockId, errorType, message };
}
