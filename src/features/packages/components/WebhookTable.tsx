import { createSignal, Show } from 'solid-js';
import { IconPencil } from '@shared/ui/icons';
import type { Workflow } from '@shared/api/types';
import { useLocalizer } from '@shared/i18n/i18n-context';
import CopyValue from '@shared/ui/CopyValue';
import Button from '@shared/ui/Button';
import Checkbox from '@shared/ui/forms/Checkbox';
import ConfirmDialog from '@shared/ui/ConfirmDialog';
import ErrorSummary from '@shared/ui/forms/ErrorSummary';
import Field from '@shared/ui/forms/Field';
import Modal from '@shared/ui/Modal';
import RadioGroup from '@shared/ui/forms/RadioGroup';
import { createForm } from '@shared/ui/forms/form';
import { Cell, Row, Table } from '@shared/ui/Table';
import Paginated, {
    createLocalPages,
    paginatedItem,
} from '@shared/ui/Paginated';
import RemoveButton from '@shared/ui/RemoveButton';
import { updateWorkflowMutation } from '@features/packages/api/workflows';
import {
    newSecret,
    paramsOf,
    setParams,
} from '@features/packages/program-edit';
import { useProgramSave } from '@features/packages/program-save';

type Webhook = Workflow['webhooks'][number];
type Respond = Webhook['respond'];
const RESPONDS: Respond[] = ['Immediately', 'OnFinish', 'ByBlock'];

/** What the caller gets back, in a few words. */
function respondLabel(
    t: (key: string, text: string) => string,
    respond: Respond
) {
    return {
        Immediately: t('webhook.respond_short.Immediately', '202 at once'),
        OnFinish: t('webhook.respond_short.OnFinish', 'The run’s output'),
        ByBlock: t('webhook.respond_short.ByBlock', 'RespondToWebhook'),
    }[respond];
}

/**
 * A workflow's webhooks (its WebhookTriggers) as a table: the address and
 * the secret (shown on request, copyable), what the caller gets back, and
 * editing (the answer, a new secret) or deleting one.
 */
export default function WebhookTable(props: { workflow: Workflow }) {
    const t = useLocalizer('workflows');
    // The hook whose secret was just replaced: its new secret shows at once.
    const [fresh, setFresh] = createSignal<number | null>(null);
    const { editing, setEditing, deletion } = useProgramSave<Webhook>(
        () => props.workflow
    );

    const url = (hook: Webhook) => `${location.origin}${hook.path}`;
    const secret = (hook: Webhook) => {
        const value = paramsOf(props.workflow.program, hook.blockId).secret;
        return typeof value === 'string' ? value : '';
    };
    const respondText = (respond: Respond) => respondLabel(t, respond);

    // Read in render: the namespace may arrive after the first one.
    const column = () => ({
        address: t('webhook.address', 'Address'),
        secret: t('webhook.secret', 'Secret'),
        respond: t('webhook.respond_title', 'Answer'),
        actions: t('ui.actions', 'Actions'),
    });

    // The workflow's webhooks, from its program: 10 to a page.
    const pages = createLocalPages(() => props.workflow.webhooks, {
        pageSize: 10,
    });
    return (
        <section class="workflow-panel">
            <div class="workflow-panel-head">
                <p class="muted">
                    {t(
                        'webhook.lead',
                        'POST to the address with the header X-Webhook-Secret; the JSON body is the run’s input.'
                    )}
                </p>
            </div>
            <Paginated list={pages} mode="pages">
                {(items) => (
                    <Table
                        data={items()}
                        headers={Object.values(column())}
                        placeholder={() => (
                            <>{t('webhook.none', 'No webhooks.')}</>
                        )}
                        tableProps={{ class: 'workflow-table' }}
                        render={({ item: hook }) => (
                            <Row props={paginatedItem}>
                                <Cell label={column().address}>
                                    <CopyValue
                                        value={url(hook)}
                                        label={t(
                                            'overview.copy',
                                            'Copy the address'
                                        )}
                                    />
                                </Cell>
                                <Cell label={column().secret}>
                                    <CopyValue
                                        value={secret(hook)}
                                        masked
                                        label={t(
                                            'webhook.copy',
                                            'Copy the secret'
                                        )}
                                        showLabel={t(
                                            'webhook.show',
                                            'Show the secret'
                                        )}
                                        hideLabel={t(
                                            'webhook.hide',
                                            'Hide the secret'
                                        )}
                                        revealed={fresh() === hook.blockId}
                                    />
                                </Cell>
                                <Cell label={column().respond}>
                                    {respondText(hook.respond)}
                                </Cell>
                                <Cell
                                    label={column().actions}
                                    props={{ class: 'actions' }}
                                >
                                    <span class="workflow-actions-cell">
                                        <Button
                                            variant="icon"
                                            aria-label={t(
                                                'webhook.edit',
                                                'Edit the webhook'
                                            )}
                                            title={t(
                                                'webhook.edit',
                                                'Edit the webhook'
                                            )}
                                            disabled={deletion.busy()}
                                            onClick={() => setEditing(hook)}
                                        >
                                            <IconPencil />
                                        </Button>
                                        <RemoveButton
                                            label={t(
                                                'webhook.delete',
                                                'Delete the webhook'
                                            )}
                                            disabled={deletion.busy()}
                                            onClick={() => deletion.ask(hook)}
                                        />
                                    </span>
                                </Cell>
                            </Row>
                        )}
                    />
                )}
            </Paginated>

            <Modal
                open={!!editing()}
                title={t('webhook.edit', 'Edit the webhook')}
                onClose={() => setEditing(null)}
            >
                <Show when={editing()}>
                    {(hook) => (
                        <WebhookForm
                            workflow={props.workflow}
                            hook={hook()}
                            onSaved={(replaced) => {
                                if (replaced) setFresh(hook().blockId);
                                setEditing(null);
                            }}
                        />
                    )}
                </Show>
            </Modal>
            <ConfirmDialog
                {...deletion.dialog}
                title={t('webhook.delete_title', 'Delete this webhook?')}
                confirm={t('ui.delete', 'Delete')}
            >
                {t(
                    'webhook.delete_body',
                    'Its address stops answering at once. It is a change of the workflow, saved as a new version.'
                )}
            </ConfirmDialog>
        </section>
    );
}

/** The header a webhook reads the sender's delivery id from, by default. */
const DELIVERY_HEADER = 'Idempotency-Key';

/**
 * One webhook's answer, delivery-id header and secret; it saves the program
 * and shows its errors.
 */
function WebhookForm(props: {
    workflow: Workflow;
    hook: Webhook;
    onSaved: (replaced: boolean) => void;
}) {
    const t = useLocalizer('workflows');
    const header = () => {
        const value = paramsOf(
            props.workflow.program,
            props.hook.blockId
        ).deliveryIdHeader;
        return typeof value === 'string' && value ? value : DELIVERY_HEADER;
    };
    const form = createForm({
        id: 'webhook',
        initial: () => ({
            respond: props.hook.respond,
            deliveryIdHeader: header(),
            replace: false,
        }),
        check: ({ deliveryIdHeader }) =>
            !/^[A-Za-z0-9_-]{1,64}$/.test(deliveryIdHeader.trim()) && {
                deliveryIdHeader: t(
                    'webhook.delivery_bad',
                    'A header name: up to 64 letters, digits, "-" or "_".'
                ),
            },
    });
    const updating = form.mutation(updateWorkflowMutation);
    const save = form.onSubmit(({ respond, deliveryIdHeader, replace }) => {
        const blockId = props.hook.blockId;
        let program = setParams(props.workflow.program, blockId, {
            respond,
            deliveryIdHeader: deliveryIdHeader.trim(),
        });
        if (replace)
            program = setParams(program, blockId, { secret: newSecret() });
        return updating.run(
            { workflow: props.workflow, changes: { program } },
            () => props.onSaved(replace)
        );
    });

    return (
        <form class="vert-form" noValidate onSubmit={save}>
            <ErrorSummary {...form.summary} />
            <RadioGroup
                {...form.control('respond')}
                legend={t('webhook.respond_title', 'Answer')}
                showLegend
                options={RESPONDS.map((option) => ({
                    value: option,
                    label: respondLabel(t, option),
                    description: t(`webhook.respond.${option}`, option),
                }))}
            />
            <Field
                {...form.input('deliveryIdHeader')}
                label={t('webhook.delivery', 'Delivery ID header')}
            />
            <Checkbox
                {...form.toggle('replace')}
                label={t('webhook.replace', 'New secret')}
                description={t(
                    'webhook.replace_short',
                    'The old one stops working at once.'
                )}
            />
            <Button type="submit" busy={form.busy()}>
                {t('settings.save', 'Save')}
            </Button>
        </form>
    );
}
