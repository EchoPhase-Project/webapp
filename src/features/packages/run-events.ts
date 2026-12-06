import type { IncomingEvent } from '@shared/api/realtime-rules';
import type {
    RunBlockFailed,
    RunCompleted,
    RunProgress,
} from '@shared/api/types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isCount = (value: unknown): value is number | null | undefined =>
    value == null || typeof value === 'number';

// The contract names the fields of each event (a renamed one fails the
// compiler here); the values are checked, as an older server can send
// anything. The data is under `run` (BlockRunEventsNotifier).

/**
 * What a `block_run.completed` event says, when it has the shape the run
 * lists show; undefined otherwise. A count the event leaves out is null, as
 * in the API's run.
 */
export function runCompletedOf(
    event: IncomingEvent<'block_run.completed'>
): RunCompleted | undefined {
    const run = event.run;
    if (!isRecord(run)) return undefined;
    const { runId, status, durationMs, errorCount } = run;
    if (typeof runId !== 'string' || typeof status !== 'string')
        return undefined;
    if (!isCount(durationMs) || !isCount(errorCount)) return undefined;
    return {
        runId,
        status,
        durationMs: durationMs ?? null,
        errorCount: errorCount ?? null,
    };
}

/**
 * What a `block_run.progress` event says (BlockRunProgressObserver: at most
 * every 250 ms); undefined for another shape.
 */
export function runProgressOf(
    event: IncomingEvent<'block_run.progress'>
): RunProgress | undefined {
    const run = event.run;
    if (!isRecord(run)) return undefined;
    const { runId, steps, blockId, blockType } = run;
    if (typeof runId !== 'string' || typeof blockType !== 'string')
        return undefined;
    if (typeof steps !== 'number' || typeof blockId !== 'number')
        return undefined;
    return { runId, steps, blockId, blockType };
}

/** What a `block_run.block_failed` event says; undefined for another shape. */
export function runBlockFailedOf(
    event: IncomingEvent<'block_run.block_failed'>
): RunBlockFailed | undefined {
    const run = event.run;
    if (!isRecord(run)) return undefined;
    const { runId, blockId, errorType, message } = run;
    if (typeof runId !== 'string' || typeof blockId !== 'number')
        return undefined;
    if (typeof errorType !== 'string' || typeof message !== 'string')
        return undefined;
    return { runId, blockId, errorType, message };
}
