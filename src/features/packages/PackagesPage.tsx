import { createSignal, For, Show } from 'solid-js';
import { A, useNavigate } from '@solidjs/router';
import { IconPlus } from '@shared/ui/icons';
import { usePageMeta } from '@shared/meta/page-meta';
import { groupErrors, type FormErrors } from '@shared/api/errors';
import { useDateFormat } from '@shared/lib/date-format';
import { useLocalizer } from '@shared/i18n/i18n-context';
import CardGrid from '@shared/ui/CardGrid';
import InlineList from '@shared/ui/InlineList';
import Button, { LinkButton } from '@shared/ui/Button';
import EmptyState from '@shared/ui/EmptyState';
import ErrorSummary from '@shared/ui/forms/ErrorSummary';
import PageHeader from '@shared/ui/PageHeader';
import { createPagedList } from '@shared/api/paged-list';
import type { WorkflowPackage } from '@shared/api/types';
import Paginated, { paginatedItem } from '@shared/ui/Paginated';
import { myPackagesInfiniteQuery } from './api/packages';
import ImportWorkflowButton from './components/ImportWorkflowButton';
import PackageEditorModal from './components/PackageEditorModal';
import PackageOrigin from './components/PackageOrigin';
import VisibilityBadge from './components/VisibilityBadge';
import { packagePath } from './package-nav';
import './packages.scss';
import './workflows.scss';

/**
 * The user's packages, where their workflows live (made here or installed
 * from Explore), and the packages others shared with them.
 */
export default function PackagesPage() {
    const t = useLocalizer('workflows');
    const navigate = useNavigate();

    usePageMeta(() => ({
        title: t('packages.title', 'Packages'),
        description: t(
            'packages.description',
            'Your packages: workflows that belong together.'
        ),
    }));

    // Own ones come first, then shared ones: the loaded pages split in two.
    const packages = createPagedList(() => myPackagesInfiniteQuery());
    const own = (items: WorkflowPackage[]) =>
        items.filter((p) => p.access === 'Owner');
    const others = (items: WorkflowPackage[]) =>
        items.filter((p) => p.access !== 'Owner');

    const [creating, setCreating] = createSignal(false);
    const [errors, setErrors] = createSignal<FormErrors>({});

    const date = useDateFormat();

    return (
        <div class="page-stack workflows-container">
            <PageHeader
                eyebrow={t('eyebrow', 'Workflows')}
                title={t('packages.title', 'Packages')}
                description={t(
                    'packages.lead',
                    'Workflows that belong together.'
                )}
                docs="packages"
                actions={
                    <>
                        <ImportWorkflowButton
                            onErrors={(e) => setErrors(groupErrors(e, []))}
                        />
                        <Button onClick={() => setCreating(true)}>
                            <IconPlus />
                            {t('ui.new_package', 'New package')}
                        </Button>
                    </>
                }
            />
            <ErrorSummary errors={errors()} />

            <Paginated list={packages} auto>
                {(items) => (
                    <>
                        <Show
                            when={own(items()).length > 0}
                            fallback={
                                <Show when={packages.loaded()}>
                                    <EmptyState
                                        action={
                                            <LinkButton href="/explore">
                                                {t(
                                                    'empty_explore',
                                                    'Find one in Explore'
                                                )}
                                            </LinkButton>
                                        }
                                    >
                                        {t(
                                            'packages.empty',
                                            'No packages yet: install one from Explore, start a new one or import a workflow.'
                                        )}
                                    </EmptyState>
                                </Show>
                            }
                        >
                            <CardGrid
                                as="ul"
                                size="medium"
                                class="workflows-list--grid"
                            >
                                <For each={own(items())}>
                                    {(p) => (
                                        <li
                                            class="workflows-item card"
                                            {...paginatedItem}
                                        >
                                            <span class="workflows-item-main">
                                                <span class="workflows-item-title">
                                                    <A
                                                        href={packagePath(p.id)}
                                                        class="workflows-item-name"
                                                    >
                                                        {p.name}
                                                    </A>
                                                    <VisibilityBadge
                                                        visibility={
                                                            p.visibility
                                                        }
                                                    />
                                                </span>
                                                <Show when={p.summary}>
                                                    <span class="muted">
                                                        {p.summary}
                                                    </span>
                                                </Show>
                                                <InlineList
                                                    class="muted workflows-item-meta"
                                                    items={[
                                                        t(
                                                            'packages.count',
                                                            '{count} workflows',
                                                            {
                                                                count: p.workflows,
                                                            }
                                                        ),
                                                        <PackageOrigin
                                                            pkg={p}
                                                        />,
                                                        date(p.updatedAt),
                                                    ]}
                                                />
                                            </span>
                                        </li>
                                    )}
                                </For>
                            </CardGrid>
                        </Show>

                        <Show when={others(items()).length > 0}>
                            <section class="workflow-section">
                                <h2>
                                    {t('packages.shared', 'Shared with you')}
                                </h2>
                                <CardGrid
                                    as="ul"
                                    size="medium"
                                    class="workflows-list--grid"
                                >
                                    <For each={others(items())}>
                                        {(p) => (
                                            <li
                                                class="workflows-item card"
                                                {...paginatedItem}
                                            >
                                                <span class="workflows-item-main">
                                                    <A
                                                        href={`/explore/${p.id}`}
                                                        class="workflows-item-name"
                                                    >
                                                        {p.name}
                                                    </A>
                                                    <InlineList
                                                        class="muted workflows-item-meta"
                                                        items={[
                                                            t(
                                                                'packages.by',
                                                                'by {name}',
                                                                {
                                                                    name:
                                                                        p.owner
                                                                            .name ||
                                                                        `@${p.owner.userName ?? ''}`,
                                                                }
                                                            ),
                                                            p.latestVersion >
                                                                0 &&
                                                                `v${p.latestVersion}`,
                                                        ]}
                                                    />
                                                </span>
                                            </li>
                                        )}
                                    </For>
                                </CardGrid>
                            </section>
                        </Show>
                    </>
                )}
            </Paginated>

            <PackageEditorModal
                open={creating()}
                onClose={() => setCreating(false)}
                onSaved={(p) => {
                    setCreating(false);
                    navigate(packagePath(p.id));
                }}
            />
        </div>
    );
}
