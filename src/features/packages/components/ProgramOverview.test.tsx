// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { screen, within } from '@solidjs/testing-library';
import { sessionClient } from '@shared/api/session-provider';
import { fakeApi, json, signedIn } from '@shared/testing/fake-api';
import { renderPage } from '@shared/testing/render-page';
import { expectNoA11yViolations } from '@shared/testing/axe';
import type { Workflow } from '@shared/api/types';
import { runKeys, type RunLive } from '@features/packages/api/runs';
import { workflow } from '@features/packages/fixtures';
import ProgramOverview from './ProgramOverview';

const run = (runId: string, status: string) => ({
    runId,
    status,
    workflowId: 'w1',
    trigger: 'manual',
    blockCount: 2,
    createdAt: '2026-10-25T10:00:00Z',
});

function renderWith(status: string, newer: ReturnType<typeof run>[] = []) {
    fakeApi({
        ...signedIn,
        'GET /api/v1/workflows/w1/runs': () =>
            json(200, {
                data: [...newer, run('r1', status)],
                nextCursor: null,
            }),
    });
    const live: RunLive = {
        steps: 2,
        block: { id: 2, type: 'Print' },
        failed: 1,
        failures: [{ blockId: 1, errorType: 'Timeout', message: 'slow' }],
    };
    // The fixture is the server's JSON (the other tests send it through
    // fakeApi); here it goes to the component as the answer would.
    const answer = workflow() as unknown as Workflow;
    renderPage(() => <ProgramOverview workflow={answer} />);
    // The session's cache comes with the page; the events wrote this.
    sessionClient().setQueryData(runKeys.live('r1'), live);
    const item = (type: string) =>
        screen.getByText(type).closest('li') as HTMLElement;
    return { item };
}

describe('ProgramOverview', () => {
    it('marks the block a busy run did last as now, and the failed ones', async () => {
        const { item } = renderWith('running');

        expect(await within(item('Print')).findByText('now')).toBeTruthy();
        expect(item('Print').classList).toContain('workflow-block--now');
        expect(within(item('WebhookTrigger')).getByText('failed')).toBeTruthy();
        await expectNoA11yViolations();
    });

    it('marks the running run, not a newer one that is only queued', async () => {
        const { item } = renderWith('running', [run('r2', 'queued')]);

        expect(await within(item('Print')).findByText('now')).toBeTruthy();
    });

    it('marks nothing once the run is done', async () => {
        const { item } = renderWith('succeeded');

        await screen.findByText('Print');
        await new Promise((r) => setTimeout(r, 20));
        expect(within(item('Print')).queryByText('now')).toBeNull();
        expect(within(item('WebhookTrigger')).queryByText('failed')).toBeNull();
    });
});
