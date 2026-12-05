import type { ApiClient } from '@shared/api/types';
import { useDateFormat } from '@shared/lib/date-format';
import { useLocalizer } from '@shared/i18n/i18n-context';
import { Table, Cell, Row } from '@shared/ui/Table';
import Paginated, {
    createLocalPages,
    paginatedItem,
} from '@shared/ui/Paginated';
import CopyValue from '@shared/ui/CopyValue';
import RemoveButton from '@shared/ui/RemoveButton';

const COLUMNS = [
    'name',
    'id',
    'expires',
    'last_used',
    'created',
    'actions',
] as const;
// Each column's key and English text; the shared words are site-wide.
const COLUMN_TEXT: Record<(typeof COLUMNS)[number], [string, string]> = {
    name: ['ui.name', 'Name'],
    // The public id a bot sends to POST /api/v1/auth/token.
    id: ['columns.id', 'Client ID'],
    expires: ['columns.expires', 'Expires'],
    last_used: ['columns.last_used', 'Last used'],
    created: ['columns.created', 'Created'],
    actions: ['ui.actions', 'Actions'],
};

export default function ApiClientsTable(props: {
    clients: ApiClient[];
    busy: boolean;
    onDelete: (client: ApiClient) => void;
}) {
    const date = useDateFormat();
    const t = useLocalizer('api-clients');

    const column = (c: (typeof COLUMNS)[number]) => t(...COLUMN_TEXT[c]);
    // Times in the profile's zone, so they read the same on any device.
    const show = (iso?: string | null) => date(iso) || '—';

    // The whole list came in one response: shown 20 to a page.
    const pages = createLocalPages(() => props.clients, { pageSize: 20 });
    return (
        <Paginated list={pages} mode="pages">
            {(items) => (
                <Table
                    data={items()}
                    headers={COLUMNS.map(column)}
                    placeholder={() => <>{t('empty', 'No API clients')}</>}
                    tableProps={{ class: 'api-clients' }}
                    render={({ item: client }) => (
                        <Row props={paginatedItem}>
                            <Cell label={column('name')} text={client.name} />
                            <Cell label={column('id')}>
                                <CopyValue
                                    value={client.id}
                                    label={t(
                                        'copy_id_named',
                                        'Copy the ID of {name}',
                                        {
                                            name: client.name,
                                        }
                                    )}
                                />
                            </Cell>
                            <Cell
                                label={column('expires')}
                                text={show(client.expiresAt)}
                            />
                            <Cell
                                label={column('last_used')}
                                text={show(client.lastUsedAt)}
                            />
                            <Cell
                                label={column('created')}
                                text={show(client.createdAt)}
                            />
                            <Cell
                                label={column('actions')}
                                props={{ class: 'actions' }}
                            >
                                <RemoveButton
                                    label={t(
                                        'ui.delete_named',
                                        'Delete {name}',
                                        {
                                            name: client.name,
                                        }
                                    )}
                                    disabled={props.busy}
                                    onClick={() => props.onDelete(client)}
                                />
                            </Cell>
                        </Row>
                    )}
                />
            )}
        </Paginated>
    );
}
