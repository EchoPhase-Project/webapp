import { createMemo, For, Show } from 'solid-js';
import { useInfiniteQuery, useQuery } from '@tanstack/solid-query';
import type { Workflow } from '@shared/api/types';
import { useLocalizer } from '@shared/i18n/i18n-context';
import {
    runLiveQuery,
    runsOfWorkflowInfiniteQuery,
} from '@features/packages/api/runs';
import { isBusy } from '@features/packages/format';

/**
 * What a workflow is: its blocks in order (its triggers have tabs of their
 * own). While a run of it is busy, the block it did last is marked "now",
 * and the blocks that failed in it "failed": from the run's live events.
 * It asks for the first page of the workflow's runs, to know which run is
 * busy (shared with the runs tab).
 */
export default function ProgramOverview(props: { workflow: Workflow }) {
    const t = useLocalizer('workflows');
    const runs = useInfiniteQuery(() =>
        runsOfWorkflowInfiniteQuery(props.workflow.id)
    );
    // The run that is on a block now: a running one before a queued one (a
    // queued run, newer, has no block yet). On the first page, newest first.
    const running = createMemo(() => {
        const items = runs.data?.pages[0]?.items ?? [];
        return (
            items.find((run) => run.status === 'running') ??
            items.find((run) => isBusy(run.status))
        );
    });
    const live = useQuery(() => ({
        ...runLiveQuery(running()?.runId ?? ''),
        enabled: !!running(),
    }));
    const current = () => (running() ? live.data?.block?.id : undefined);
    const failed = () =>
        new Set(
            running() ? (live.data?.failures ?? []).map((f) => f.blockId) : []
        );

    return (
        <div class="workflow-overview">
            <section class="workflow-section">
                <h2>
                    {t('overview.blocks', 'Blocks ({count})', {
                        count: props.workflow.program.blocks.length,
                    })}
                </h2>
                <ol class="workflow-blocks">
                    <For each={props.workflow.program.blocks}>
                        {(block) => (
                            <li
                                classList={{
                                    'workflow-block--off': !!block.disabled,
                                    'workflow-block--now':
                                        current() === block.id,
                                }}
                            >
                                <span class="workflow-block-id">
                                    #{block.id}
                                </span>
                                <span class="workflow-block-type">
                                    {block.type}
                                </span>
                                <Show when={block.name}>
                                    <span class="muted">{block.name}</span>
                                </Show>
                                <Show when={block.disabled}>
                                    <span class="muted">
                                        {t('overview.disabled', 'skipped')}
                                    </span>
                                </Show>
                                <Show when={current() === block.id}>
                                    <span class="pill pill--busy">
                                        {t('overview.now', 'now')}
                                    </span>
                                </Show>
                                <Show when={failed().has(block.id)}>
                                    <span class="pill pill--bad">
                                        {t('overview.failed', 'failed')}
                                    </span>
                                </Show>
                            </li>
                        )}
                    </For>
                </ol>
            </section>
        </div>
    );
}
