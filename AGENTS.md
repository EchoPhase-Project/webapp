# AGENTS.md: EchoPhase webapp

This repository contains the EchoPhase web client. The client uses SolidJS
and Vite, and nginx serves it. The full rules for persons are in
[CONTRIBUTING.md](CONTRIBUTING.md) and in the files of
[docs/contributing/](docs/contributing/), one for each topic. The reasons
for the large decisions are in [docs/adr/](docs/adr/). This file is the
short version for coding agents. If this file and those files are
different, those files and the code are correct. Then correct this file.

## Commands

Get the tools from mise. Run `mise install --locked`, then run
`mise run install`.

| Task                     | Command                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| Run all CI checks        | `mise run check` (contract types, tsc, ESLint, Prettier, tests, build)                    |
| Examine the types        | `npx tsc --noEmit -p .`                                                                   |
| Run the linter           | `npm run lint`                                                                            |
| Format the code          | `npm run format` (to examine the format only, run `npm run format:check`)                 |
| Run the tests            | `mise run test` (Vitest gets all extra arguments)                                         |
| Start the dev server     | `mise run dev` (it sends `/api/` to `API_TARGET`, the default is `http://localhost:8080`) |
| Make the API types again | `mise run gen:api` (first, run `mise run contract:pull`)                                  |

Before you stop, make sure that the type check, the linter, the format check,
and the tests are successful.

`mise run check` runs its steps in parallel. Each output line starts with the
name of its step, for example `[check:lint]`. To run one step, run its task,
for example `mise run check:types`. The ESLint cache of `check:lint` is for
local runs only. If `CI` is set, ESLint runs without the cache.

## Layout

- `src/app/`: the entry point, the layout, the routes (`Router.tsx`), and
  the navigation. These skeleton files stay flat. The header, the footer, and
  the brand tile are in folders: `Header/`, `Footer/`, `BrandTile/`.
- `src/features/<name>/`: one feature. A feature contains these items:
    - `XPage.tsx`. This file only assembles the page.
    - `components/`.
    - `api.ts`, or `api/<entity>.ts` if the feature has more than one
      entity.
    - `<name>.scss`.
    - Tests, adjacent to the code.
- `src/shared/`: `api/`, `consent/`, `i18n/`, `ui/`, `nav/`, `theme/`, `lib/`,
  `styles/`, `meta/`, `testing/`.
- `src/shared/lib/`: helpers that have no domain. If a helper belongs to a
  domain (the API layer, consent, one component), put it in the folder of
  that domain.
- `src/shared/ui/<Name>/`: one shared component, in a folder. Thus, the
  import is `@shared/ui/<Name>`.
- `src/shared/ui/forms/`: the form controls and `forms.scss`, which they
  share. Import them as `@shared/ui/forms/<Name>`.
- `src/shared/ui/icons.ts`: all icons.
- `src/dev/`: the component playground (`/dev`). It is in the dev server
  and in a build with `VITE_DEV_TOOLS=true`. The list of its pages is in
  `src/dev/routes.ts`.
- `src/static/locales/`: the translations.

## Rules

### Imports

The full rules are in [layout.md](docs/contributing/layout.md).

- Import through the aliases: `@app`, `@features`, `@shared`, `@dev`,
  `@static`. Do not use `../`.
- A feature imports only `shared` and its own files.
- `shared` does not import features or `app`.
- ESLint enforces these rules.

### Developer aids

The full rules are in [code-style.md](docs/contributing/code-style.md).

- Put a developer aid behind `import.meta.env.DEV_TOOLS`. Do not read
  `import.meta.env.DEV` directly. ESLint enforces this rule.
- `DEV_TOOLS` is true in the dev server and in a build with
  `VITE_DEV_TOOLS=true`. It controls the `/dev` pages, the Query devtools,
  and the error details.
- `mise run check` fails if the usual build contains these aids.

### Solid

The full rules are in [code-style.md](docs/contributing/code-style.md).

- Do not destructure props. Read `props.x` in JSX or in effects. Use
  `splitProps`.
- The `solid/reactivity` rule causes an error.

### API

The full rules are in [data.md](docs/contributing/data.md) and
[forms.md](docs/contributing/forms.md).

- Do not edit `src/shared/api/schema.d.ts`. The generator makes this file from
  the server contract.
- Do not write response types manually in `shared/api/types.ts`.
- All API calls go through TanStack Query. Write the descriptions of a
  feature in its `api.ts` or `api/<entity>.ts`.
- Import `api` and `request` from `shared/api/client.ts` only in these API
  files and in `shared/api/auth.ts`. Components import the descriptions.
  ESLint enforces this rule.
- Give the exports these names: `<entity>Keys`, `<noun>Query`,
  `<noun>InfiniteQuery`, `<verb><Entity>Mutation`, `<noun>Realtime`. For other exports,
  `src/app/structure.test.ts` has a short list.
- To send a file, use `multipart(fields)`. Do not write `as unknown as` for
  a body.
- If the contract gives an action the `Idempotency-Key` header, add
  `meta: IdempotentMeta` to its description. Send `idempotencyHeader(v)`
  in the call. `createSubmit` gives the key.
- If a description needs a different `staleTime`, set it in the
  description.
- Show the states of a read with `QueryState` from `@shared/ui/QueryState`:
  `<QueryState query={x}>{(data) => …}</QueryState>`. Do not write a
  `Switch` with `LoadError` for a read.
- `QueryState` shows `LoadError` with a retry in place of the data. It also
  shows the `empty` text in an `EmptyState`, and the `notFound` text for a 404.
- Do not throw an error from a page for a failed read. The layout catches
  a page that throws in `PageErrorBoundary`. That boundary is only for
  errors in the code.
- Show the load state of data with `query.isPending`. Do not put
  `<Suspense>` in a page or around a page.
- In `src/app/pages.ts`, load each page with `lazyPage(() => import(...))`.
  Do not use `lazy`.
- Give `lazyPage` the `skeleton` option that agrees with the page:
  `table`, `cards`, `list`, `settings`, `detail`, or `document`. The default
  is `header`. The form also sets the width of the page.
- To show that data loads, give `QueryState` a `placeholder` (`[]` for a
  list). The children then show in a `SkeletonScope` while the query is
  pending, and shared components show their loading form.
- Keep a static `PageHeader` outside `QueryState`. `SessionsPage` is the
  example.
- If a part of a page loads without `QueryState`, wrap it in
  `SkeletonScope` with `when={query.isPending}`.
- If a shared component shows data, give it a loading form under
  `useSkeleton(props)`. Do not give it a `loading` prop.
- Add `SkeletonProps` to the props of such a component. Then
  `skeleton={false}` turns off its own loading form. The components inside
  it keep their forms.
- If a list comes one page at a time, use `createPagedList(describe)` from
  `shared/api/paged-list.ts`. Write the `…InfiniteQuery` description with
  `cursorPages`.
- Show such a list with `Paginated` from `@shared/ui/Paginated`. Do not
  write "Show more", `LoadError`, or the empty text around the list.
- If a list is whole on the client (one response, a workflow's webhooks),
  use `createLocalPages(items, { pageSize })` and `Paginated`. Do not slice
  an array into pages yourself.
- Use `mode="more"` (the default) or `mode="pages"`. Add `auto` to load the
  next page when the end of the list comes into view.
- Give each item `paginatedItem`: `<Row props={paginatedItem}>`,
  `<Masonry itemProps={paginatedItem}>`, or `<li {...paginatedItem}>`. Then
  the focus goes to the first new item.
- If the list has markup of its own, use `createPagination(list, { mode })`.
- If such a list shows the newest item first, use `refreshHead` for a new
  item. If it shows the oldest item first, use `appendItem` for a new item.
- To change or remove one item, use `patchItem` or `removeItem`. Do not
  invalidate the list.
- To build a form, use `createForm` from `@shared/ui/forms/form`. Spread its
  bindings on the controls.
- Use `form.input(name)` for `Field` and `TextArea`. Use
  `form.control(name)` for `Select`, `RadioGroup`, `TimeZoneField`,
  `MarkdownEditor`, and `Combobox`. Use `form.toggle(name)` for `Checkbox`
  and `Switch`.
- Do not destructure a binding. Do not make one signal for each field.
- Give the saved values to `initial`. Do not copy them with `createEffect`
  or `createMemo`. A field that the user did not change follows them.
- Put `<ErrorSummary {...form.summary} />` at the top of the form.
- Write the submit with `form.onSubmit(send)`. In `send`, call `run` of
  `form.mutation(describe)`.
- Put a check in the browser in the `check` option. Do not add a validation
  library.
- A form in a `Modal` saves with its own `form.mutation`. Do not give it
  the `busy` or the `errors` of the parent.
- If the fields come from the data (one for each connection), keep one
  field with a record. Then use only `onSubmit` and `summary`. Refer to
  `InstallModal.tsx`.
- `createForm` uses `createSubmit` from `shared/api/submit.ts`. If an action
  has no form, use `createSubmit()` and its `mutation(describe)` directly.
- Put the cache changes in the `onSuccess` of the description. Put only the
  form steps (close, go to a page) in `onOk`.
- If each row of a list saves on its own, use `createSubmit()` and
  `runFor(key, vars, onOk)`. Do not use `createForm` for these rows.
  `busy(key)` and `errors(key)` then apply only to that row.
- Each action shows its errors. Do not ignore a failed result. If the action
  has no dialog, show an `ErrorSummary` adjacent to it.
- If an action has a `ConfirmDialog`, use `createConfirm(describe, vars,
onOk)` from `@shared/ui/ConfirmDialog`. Open the dialog with `ask(item)`,
  and spread `dialog` on the `ConfirmDialog`.
- `createConfirm` closes the dialog only after a success. A failure stays in
  the dialog. Do not write an item signal, a cancel function, or
  `setErrors({})` for a dialog.
- Put the page steps (go to a page) in `onOk` of `createConfirm`.

### Realtime events

The full rules are in
[data.md](docs/contributing/data.md#realtime-events).

- If an event changes data in the cache, write a rule for it. Put the rule
  in the `<noun>Realtime` object of the API file of the feature. Add the
  object to `src/app/realtime-rules.ts`.
- Do not change the cache in a `useRealtimeEvent` subscriber. Use the
  subscriber only for a reaction on the screen.
- Put the keys that the events keep current in `keys`. If the server
  sends `resync` after a reconnect, the open queries of these keys load
  again.
- The event types come from the contract. In `parse`, examine the values
  of the `IncomingEvent`, and return a type from `shared/api/types.ts`.
- In tests, send events with `emit` or `realtimeEvent`. Use
  `emitMalformed` only to test an incorrect shape.

### Session

The full rules are in [data.md](docs/contributing/data.md#the-session).

- Change the user only with `startSession` and `endSession`.
- Keep user data in Query, in a component under `SessionProvider`, or in
  `sessionScoped` from `shared/api/session-provider.tsx`.
- Do not put `createSignal` or `createStore` at the top of a feature
  module. ESLint enforces this rule.
- To keep user data in the browser storage, use `sessionStore`.
- To reset an external system for a new user, use `onSessionChange`.

### UI and styles

The principles behind these rules, and the voice of the UI texts, are in
[ux-principles.md](docs/contributing/ux-principles.md). If no rule applies
to a new screen, use these principles.

The full rules are in [ui.md](docs/contributing/ui.md),
[forms.md](docs/contributing/forms.md),
[styles.md](docs/contributing/styles.md), and
[layout.md](docs/contributing/layout.md).

- Before you write new markup, use the components in `src/shared/ui`:
  Button, LinkButton, HeaderButton, Tabs, NavTabs, Field, TimeZoneField, TextArea,
  MarkdownEditor, Select, Checkbox, RadioGroup, Listbox, Combobox, Modal,
  ConfirmDialog, Popover, Card, SettingsCard, ShareList, RemoveButton,
  BackLink, Table, Masonry, EmptyState, PageHeader, Switch, LoadError,
  QueryState, Paginated, InlineList, CopyValue, CardGrid, SkeletonScope,
  SkeletonText, SkeletonBlock, PageSkeleton.
- If you add a shared component, show it on a page in `src/dev/`. If you
  make a new page, add one entry for it to the list in `src/dev/routes.ts`.
- A non-modal panel (a menu, a list, a notifications panel) opens with
  `Popover`. A modal opens with `Modal`.
- The trigger of a `Popover` belongs to the caller. It changes `open` and
  sets `aria-expanded` and `aria-controls`. Give `onClose`, and set `open`
  to false in it.
- If a control must have its own panel, use `createPopover` from
  `@shared/ui/Popover`.
- Select the list control for a choice with these rules:
    - For a usual choice in a form, use the native `Select`
      (`@shared/ui/forms/Select`).
    - For a short choice with its own look and no text input, use
      `Combobox`. An example is `LanguageSelect` in the header.
    - For a long list with a search, use `Combobox` with `editable`. An
      example is `TimeZoneField`.
    - For a list that is always visible, use `Listbox`. It accepts one
      choice or more than one choice (`multiple`).
- Give an editable `Combobox` the texts `resultsText`, `noResults`, and
  `moreResults` from `ui.*` keys.
- Do not write a list control of your own. For the keys and the option ids,
  use `createOptionList` from `@shared/ui/Listbox`.
- To find options that agree with a typed text, use `matchOptions` from
  `@shared/lib/text-match`. Do not give it empty fields.
- If the user selects the selected value again, `Listbox` and `Combobox` do
  not call `onChange`.
- `Field` and `TextArea` give the event to `onInput`. All other controls
  give the value to `onChange`.
- Give each form control the errors of its field with `errors`: `Field`,
  `TextArea`, `MarkdownEditor`, `Select`, `TimeZoneField`, `Checkbox`,
  `RadioGroup`, `Switch`, `Combobox`.
- If a component has its own stylesheet, give it a folder `<Name>/`. The
  folder contains `<Name>.tsx`, its `.scss`, its tests, and `index.ts`. This
  rule applies to `src/shared/ui` and to `src/app`.
- `index.ts` exports the default export and the named exports of the
  component.
- If a component uses `forms.scss`, put it in `src/shared/ui/forms/`. Do not
  give it a folder.
- If only the app uses a component, put it in `src/app/`. Do not put it in
  `src/shared/ui`.
- On a settings page, put each part in a `SettingsCard`. Do not make a
  `Card` with an `h2` for it.
- Do not write `<button>`, `<select>`, `<textarea>`, or a checkbox or radio
  `<input>` outside `src/shared/ui` and `src/shared/nav`. ESLint enforces
  this rule.
- If a full card or row opens an item, it can be a `<button>`. Then disable
  the rule on that line and write the reason.
- If a link must look like a button, use `LinkButton` from
  `@shared/ui/Button`. Do not put the `btn` class on `<A>` or `<a>`.
  ESLint enforces this rule.
- Use `Button` for an action on the page. Use `LinkButton` for a move to a
  page, a download, or another site.
- `LinkButton` adds the arrow and `rel` to a link to another site. Do not
  add an arrow icon or `rel="noopener noreferrer"` yourself.
- A `ConfirmDialog` always asks about an item. `createConfirm` gives it
  `item` and `onConfirm(item)`. If the dialog is about the page, give the
  entity, or a word such as `'all'`, to `ask`. Do not use `open={!!x()}`
  and `x()!`.
- Import each icon from `@shared/ui/icons`. Only `icons.ts` imports an icon
  library. ESLint enforces this rule.
- To show an API time, use `useDateFormat()` from `@shared/lib/date-format`.
- To show a value with a copy button (an id, an address, a secret), use
  `CopyValue`. For a secret, add `masked`.
- Before you write a debounce, a click-outside close, or another copy
  button, use the helper in `src/shared/lib`: `createDebounced`,
  `createDismiss`, `createClipboard`. If a `Popover` can close the panel,
  do not use `createDismiss`.
- Each page starts with `PageHeader`.
- A brand page (About) starts with `PageHeader hero`. Do not make a hero
  of your own. Use `hero` only where `.patterned` is allowed.
- Each page sets its title and description with
  `usePageMeta(() => ({ title, description }))`. Do not add " · EchoPhase".
- Put the content of a page in an element with the `page-stack` class.
- Before you copy a style rule, examine the mixins in
  `shared/styles/mixins.scss` (`mix.input-frame`, `mix.plain-list`).
- For a row of buttons, use the `actions-row` class (add
  `actions-row--end` for the right side). For a small label, use `badge`.
  For a status word, use `pill pill--ok` (or `--bad`, `--busy`, `--quiet`).
- For cards of one size side by side, use `CardGrid` (`size="small"` or
  `"medium"`, `stretch`, `as="ul"`). For cards of very different heights,
  use `Masonry`. Do not write `repeat(auto-fill, …)` yourself.
- For short parts on one line with a dot between them, use `InlineList`:
  `<InlineList items={[a, b]} />`. Do not write `' · '`. It omits empty
  parts.
- A list option can have a `hint` with parts (`['Bamako', 'UTC+0']`). Then
  the hint shows them with `InlineList`.
- Inside a translated string, keep the `·` character. Do not use
  `InlineList` there.
- Use only the colour tokens in `shared/styles/tokens.scss`. The tokens
  include the two themes. `palette.test.ts` examines the contrast.
- Do not use hex colours in components.
- All stylesheets are global. Start each class name with the name of the
  component or the feature.
- Do not apply styles to bare elements outside `global.scss`.
- For an offset from the frame (the bar and the rail), use the tokens
  `--header-height` and `--nav-collapsed`. Do not write the values.
- A page gets its maximum width from the `skeleton` option of `lazyPage`
  (`PAGE_WIDTHS`): `text`, `default`, or `wide`. Do not set `max-width` on
  a page.
- If a table has few columns, give `lazyPage` the `width: 'default'`
  option.
- For the space at the sides of a page, use `--page-gutter`.
- If an element on a page is sticky, set `top` below the bar on desktop.
- Use the `.patterned` background only for brand areas: the sign-in card,
  empty states, the outage screen, and the About page.

### a11y (accessibility)

The full rules are in [a11y.md](docs/contributing/a11y.md).

- The keyboard must get access to all controls.
- The focus must be visible.
- Give a field its frame with `mix.input-frame`. Then its focus ring shows
  only for the keyboard (`data-focus-by`, `shared/lib/focus-modality.ts`).
- All fields must have labels.
- Do not use colour as the only signal.
- Animations must obey `prefers-reduced-motion`.
- Icons are `aria-hidden="true"` by default (`decorative` in `icons.ts`).
  Do not write `aria-hidden` on an icon.
- If a control shows only an icon, give the name to the control:
  `aria-label`, or the `label` of `HeaderButton` and `RemoveButton`.
- Each dialog has a title as its accessible name. `Modal` does this.
- Put temporary messages in a live region (`role="status"`, or
  `role="alert"` for errors). Keep the region on the page. Change only its
  text.
- Do not put a secret or a token in a live region. Announce a short
  message, and keep the value as normal text next to it.

### i18n (translations)

The full rules are in [i18n.md](docs/contributing/i18n.md).

- Send each string that the user sees through i18n:
  `t('key', 'English fallback')`.
- If a string contains a value, give the value to `t()`:
  `t('key', 'Delete {name}', { name })`. Do not use `.replace()` on the result.
- Words that many pages show are `ui.*` keys in `<lang>.json`:
  `t('ui.delete', 'Delete')`. Do not copy them to a page file.
- Add new keys only to the English files: `<lang>.json` or
  `<page>.en.json`. Weblate supplies the other languages.
- If you remove a key or change its name, do this in all language files.

### Privacy and public pages

The full rules are in [privacy.md](docs/contributing/privacy.md) and
[new-page.md](docs/contributing/new-page.md).

- Code that collects visitor data must go through `shared/consent/consent.ts`
  and `shared/consent/optional-services.ts`.
- If you add a public page, add an `Allow:` line for it in
  `public/robots.txt`.

### Tests

The full rules are in [tests.md](docs/contributing/tests.md).

- Start each component test with `// @vitest-environment jsdom`.
- Use `fakeApi()` and `renderPage()` from `shared/testing`.
- Each component test includes the axe check:
  `await expectNoA11yViolations()` from `shared/testing/axe`.

## Dependencies

Renovate updates the dependencies of this repository: packages, tools,
images, and GitHub Actions. Its settings are in `renovate.json`.

- Do not add Dependabot or another update tool.
- Pin each GitHub Action to a commit SHA, with the version in a comment:
  `uses: owner/action@<sha> # v1.2.3`. Renovate updates the SHA and the
  comment.

## Commits

Use Conventional Commits. CI examines the commit messages.

- Use these types: `feat:`, `fix:`, `refactor:`, `perf:`, `docs:`, `test:`,
  `ci:`, `build:`, `chore:`.
- Add a scope if it helps the reader, for example `fix(i18n): …`.
- Mark incompatible changes with `!`.
