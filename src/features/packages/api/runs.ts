import {
    infiniteQueryOptions,
    mutationOptions,
    queryOptions,
    skipToken,
    type Query,
    type QueryClient,
} from '@tanstack/solid-query';
import { api, request } from '@shared/api/client';
import type {
    BlockRun,
    BlockRunDetails,
    BlockRunPage,
    RunStarted,
} from '@shared/api/types';
import {
    cursorPages,
    patchItem,
    refreshHead,
    type CursorListOptions,
    type Page,
} from '@shared/api/paged-list';
import { realtimeRule, type RealtimeRules } from '@shared/api/realtime-rules';
import {
    runBlockFailedOf,
    runCompletedOf,
    runProgressOf,
} from '@features/packages/run-events';

// Runs: of one workflow, or of all a package's workflows, newest first; and
// one run's result.

export const runKeys = {
    all: ['runs'] as const,
    ofWorkflow: (id: string) => [...runKeys.all, 'workflow', id] as const,
    ofPackage: (id: string) => [...runKeys.all, 'package', id] as const,
    detail: (runId: string) => [...runKeys.all, 'detail', runId] as const,
    /** A running run's progress: only events write it, the API has none. */
    live: (runId: string) => [...runKeys.all, 'live', runId] as const,
};

/** A run list item's id. */
export const runId = (run: BlockRun) => run.runId;

const RUNS_PAGE = 20;

const pageOf = (page: BlockRunPage): Page<BlockRun> => ({
    items: page.data,
    next: page.nextCursor ?? null,
});

export const runsOfWorkflowInfiniteQuery = (id: string) =>
    infiniteQueryOptions({
        queryKey: runKeys.ofWorkflow(id),
        queryFn: async ({ pageParam, signal }) =>
            pageOf(
                await request<BlockRunPage>(
                    api.GET('/api/v1/workflows/{id}/runs', {
                        params: {
                            path: { id },
                            query: { limit: RUNS_PAGE, cursor: pageParam },
                        },
                        signal,
                    })
                )
            ),
        ...cursorPages,
    });

/** The runs of all its workflows. */
export const runsOfPackageInfiniteQuery = (id: string) =>
    infiniteQueryOptions({
        queryKey: runKeys.ofPackage(id),
        queryFn: async ({ pageParam, signal }) =>
            pageOf(
                await request<BlockRunPage>(
                    api.GET('/api/v1/workflow-packages/{id}/runs', {
                        params: {
                            path: { id },
                            query: { limit: RUNS_PAGE, cursor: pageParam },
                        },
                        signal,
                    })
                )
            ),
        ...cursorPages,
    });

/** One run with its result (output, variables, errors) while kept. */
export const runQuery = (runId: string) =>
    queryOptions({
        queryKey: runKeys.detail(runId),
        queryFn: ({ signal }) =>
            request<BlockRunDetails>(
                api.GET('/api/v1/blocks/runs/{runId}', {
                    params: { path: { runId } },
                    signal,
                })
            ),
    });

/**
 * A run now, active or not, with this input (a JSON value). The new run
 * shows on top of the workflow's and the package's run lists (one request
 * of each first page), also when no event comes.
 */
export const runWorkflowMutation = (queryClient: QueryClient) =>
    mutationOptions({
        mutationKey: [...runKeys.all, 'start'] as const,
        mutationFn: (v: { id: string; packageId: string; input?: unknown }) =>
            request<RunStarted>(
                api.POST('/api/v1/workflows/{id}/runs', {
                    params: { path: { id: v.id } },
                    body: { input: v.input },
                })
            ),
        onSuccess: (_, v) => {
            void refreshHead(
                queryClient,
                runsOfWorkflowInfiniteQuery(v.id),
                runId
            );
            void refreshHead(
                queryClient,
                runsOfPackageInfiniteQuery(v.packageId),
                runId
            );
        },
    });

/**
 * The description of the run list a query is for; undefined for the other
 * run queries (a run's details, a list's head).
 */
function runListOf(query: Query): CursorListOptions<BlockRun> | undefined {
    const [, kind, id, ...rest] = query.queryKey;
    if (typeof id !== 'string' || rest.length > 0) return undefined;
    if (kind === 'workflow') return runsOfWorkflowInfiniteQuery(id);
    if (kind === 'package') return runsOfPackageInfiniteQuery(id);
    return undefined;
}

const isRunList = (query: Query) => runListOf(query) !== undefined;

/**
 * A run started: the first page of each open run list fetched again and
 * merged in (one request each); closed ones only marked stale, so they are
 * fetched when opened.
 */
export async function refreshRunLists(queryClient: QueryClient) {
    void queryClient.invalidateQueries({
        queryKey: runKeys.all,
        type: 'inactive',
        predicate: isRunList,
        refetchType: 'none',
    });
    const open = queryClient.getQueryCache().findAll({
        queryKey: runKeys.all,
        type: 'active',
        predicate: isRunList,
    });
    await Promise.all(
        open.flatMap((query) => {
            const list = runListOf(query);
            return list ? [refreshHead(queryClient, list, runId)] : [];
        })
    );
}

/** What a `block_run.progress` event says: steps so far, the block just done. */
export interface RunProgress {
    runId: string;
    steps: number;
    blockId: number;
    blockType: string;
}

/** What a `block_run.block_failed` event says. */
export interface RunBlockFailed {
    runId: string;
    blockId: number;
    errorType: string;
    message: string;
}

/** A running run as its events tell it, until it is done. */
export interface RunLive {
    steps: number;
    /** The block done last; none before the first progress event. */
    block?: { id: number; type: string };
    /**
     * The blocks that failed so far. The rows do not count them: the server
     * stores a run's error count only when it is done, and any first-page
     * refresh brings that stored count back.
     */
    failed: number;
    /** The newest of them, oldest first (at most LIVE_FAILURES). */
    failures: Omit<RunBlockFailed, 'runId'>[];
}

const LIVE_FAILURES = 20;

/**
 * A run's live progress, from the cache only: `skipToken`, so nothing is
 * fetched; it is undefined until an event comes, and removed when the run
 * is done (the API's run and details are then the truth). It is kept while
 * no list shows the run (gcTime Infinity), so a long run's failures stay.
 */
export const runLiveQuery = (runId: string) =>
    queryOptions<RunLive>({
        queryKey: runKeys.live(runId),
        queryFn: skipToken,
        staleTime: Infinity,
        gcTime: Infinity,
    });

/** Writes a run's live entry; an entry made here keeps runLiveQuery's gcTime. */
function updateLive(
    queryClient: QueryClient,
    id: string,
    next: (live: RunLive) => RunLive
) {
    // One default for every live entry (a prefix of their keys).
    queryClient.setQueryDefaults([...runKeys.all, 'live'], {
        gcTime: Infinity,
    });
    queryClient.setQueryData<RunLive>(runKeys.live(id), (live) =>
        next(live ?? { steps: 0, failed: 0, failures: [] })
    );
}

/** Patches the run's row in every run list held, on any loaded page. */
function patchRunRows(
    queryClient: QueryClient,
    id: string,
    patch: Partial<BlockRun> | ((run: BlockRun) => Partial<BlockRun>)
) {
    const lists = queryClient
        .getQueryCache()
        .findAll({ queryKey: runKeys.all, predicate: isRunList });
    for (const query of lists)
        patchItem<BlockRun>(queryClient, query.queryKey, id, patch, runId);
}

/**
 * A queued run's rows say running once its first event comes. Nothing else
 * of the row changes: a new row object would remount it (and drop the focus)
 * at each event, and a run done stays done.
 */
const startRows = (queryClient: QueryClient, id: string) =>
    patchRunRows(queryClient, id, (run) =>
        run.status === 'queued' ? { status: 'running' } : {}
    );

/** A step of a running run: on its live entry (no request). */
export function patchRunProgress(queryClient: QueryClient, p: RunProgress) {
    startRows(queryClient, p.runId);
    updateLive(queryClient, p.runId, (live) => ({
        ...live,
        steps: p.steps,
        block: { id: p.blockId, type: p.blockType },
    }));
}

/**
 * A block of a running run failed: counted and kept on its live entry (no
 * request). The completed event sets the run's final count.
 */
export function patchRunBlockFailed(
    queryClient: QueryClient,
    { runId: id, ...failure }: RunBlockFailed
) {
    startRows(queryClient, id);
    updateLive(queryClient, id, (live) => ({
        ...live,
        failed: live.failed + 1,
        failures: [...live.failures, failure].slice(-LIVE_FAILURES),
    }));
}

/** What a `block_run.completed` event says about a run. */
export interface RunCompleted {
    runId: string;
    status: string;
    durationMs: number | null;
    errorCount: number | null;
}

/**
 * A run done: its row patched from the event in every run list held, open
 * or closed, on any loaded page (no request). Its details, when open, are
 * fetched again: they hold steps and errors the event does not.
 */
export function patchRunLists(queryClient: QueryClient, done: RunCompleted) {
    patchRunRows(queryClient, done.runId, {
        status: done.status,
        durationMs: done.durationMs,
        errorCount: done.errorCount,
    });
    void queryClient.invalidateQueries({
        queryKey: runKeys.detail(done.runId),
        exact: true,
    });
    queryClient.removeQueries({
        queryKey: runKeys.live(done.runId),
        exact: true,
    });
}

/**
 * The run events and the cache they keep current: a new run merged on top
 * of the open lists (one request each); a step or a failed block of a
 * running run, and a run done, patched from their events (none). Progress is
 * only a preview: an event of another shape is dropped, not fetched for.
 * After a reconnect the lists and an open run's details are fetched again,
 * and the live entries go: the runs they followed may be done by now, and a
 * run still busy gets a new one from its next step.
 */
export const runRealtime: RealtimeRules = {
    events: {
        'block_run.started': realtimeRule({
            parse: () => true,
            apply: (_, queryClient) => void refreshRunLists(queryClient),
        }),
        'block_run.completed': realtimeRule({
            parse: runCompletedOf,
            apply: (done, queryClient) => patchRunLists(queryClient, done),
            fallback: (queryClient) => void refreshRunLists(queryClient),
        }),
        'block_run.progress': realtimeRule({
            parse: runProgressOf,
            apply: (p, queryClient) => patchRunProgress(queryClient, p),
        }),
        'block_run.block_failed': realtimeRule({
            parse: runBlockFailedOf,
            apply: (f, queryClient) => patchRunBlockFailed(queryClient, f),
        }),
    },
    keys: [runKeys.all],
    resync: (queryClient) =>
        queryClient.removeQueries({ queryKey: [...runKeys.all, 'live'] }),
};
