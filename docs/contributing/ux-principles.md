# UX principles

The other files in `docs/contributing/` tell how to build a part of the UI.
This file tells which principles the UI obeys, and why. If a rule in another
file seems strange, find its principle here. If you add a new screen and no
rule applies, use these principles.

Each principle has the rule, the reason, and the files and ADRs that
implement it.

## 1. The server is the source of the data

Change the cache only from an answer of the server or from a realtime event.
Do not show a change before the server accepts it. The server can refuse a
change, and then the screen shows a state that does not exist.

The cache rules are in [data.md](data.md): `patchItem`, `refreshHead`, the
`onSuccess` of a description. If two persons change one item, the server
refuses the second change with a version conflict (`expectedStamp`). The
user then sees "Someone changed this meanwhile. Open it again to see their
change, then make yours."

## 2. An error stays at its action

Show an error next to the action that failed. Keep a dialog open after a
failure, with the error in it. Close the dialog only after a success. The
user must see which action failed and must not type the data again.

- A form shows `ErrorSummary` at the top and the field errors at the fields
  ([forms.md](forms.md)).
- `createConfirm` and `form.mutation` close their dialog only after a
  success.
- A row of a table that saves alone shows its own error (`runFor`).
- The webapp has no toasts. A toast goes away, and it is far from the
  action.

## 3. An action that cannot be undone asks first

Before an action that cannot be undone, open a `ConfirmDialog`. Name the
item in the dialog. Tell what happens after the action. The webapp has no
undo, so the dialog is the last chance to stop.

- The text tells the result, for example "{name} stops working at once:
  bots and scripts using it can no longer sign in" or "{title} is deleted
  for good, for everyone it is shared with too".
- The focus starts on Cancel. Then a second press of Enter does not delete
  the item.
- Do not ask about an action that can be undone. A dialog that asks too
  often teaches the user to confirm without a read.

## 4. Each state has its own view

Design every state of a screen: loading, empty, error, not found, and no
service. A screen that shows only its data is broken in the other states.

- **Loading:** skeletons in the shape of the content, not a spinner
  (`QueryState`, `SkeletonScope`, the `skeleton` option of `lazyPage`; ADR
  [0001](../adr/0001-query-without-suspense.md) and
  [0008](../adr/0008-skeleton-prop.md)).
- **Empty:** a text in `EmptyState` that tells the next step, for example
  "No packages yet: install one from Explore, start a new one or import a
  workflow."
- **Error:** `LoadError` with a retry in place of the data.
- **Not found:** the `notFound` text of `QueryState`.
- **No service:** the outage screen. It examines the status of the service
  and loads the page again when the service is back.

## 5. The old content stays while the new content loads

Keep the current content on the screen until its replacement is ready. Do
not replace a list with a skeleton for a second time. Content that goes and
comes back makes the user lose the place and the focus.

- The cache shows its data at once and refreshes it in the background (ADR
  [0010](../adr/0010-all-api-through-query.md)).
- `Paginated` in the `pages` mode shows the nearest loaded page while the
  next page loads (ADR [0014](../adr/0014-paginated.md)).
- A realtime event changes a row in place. It does not make a new row, so
  the focus stays on its control.

## 6. The address is the state

Give each part of a page its own address. Keep the search and the filters
in the URL. Then a link opens the same view, and Back returns to the
previous view.

- A page with parts uses `usePageSection` and an address for each part, not
  `?tab=` ([layout.md](layout.md)).
- Explore and the notes keep their search in the URL (`useSearchParams`).

## 7. The keyboard does all the work

Make each control usable with the keyboard alone. After an action, move the
focus to where the work continues. Some users cannot use a mouse, and many
users work faster without one.

- The focus ring shows when the keyboard moved the focus (ADR
  [0007](../adr/0007-focus-ring-keyboard-only.md)).
- After "Show more", the focus goes to the first new item. After a failed
  submit, it goes to the error summary.
- Each list control follows its WAI-ARIA pattern (ADR
  [0011](../adr/0011-three-list-controls.md)).
- The rules are in [a11y.md](a11y.md).

## 8. Announce what is important, and only once

Put the result of an action in a live region. Use `role="alert"` only for
errors. Do not announce text that changes often. A screen reader that talks
all the time hides the messages that matter.

- Do not put a changing text, such as the step of a run, in the name of a
  control or in a live region.
- Do not put a secret in a live region ([a11y.md](a11y.md)).
- Animations obey `prefers-reduced-motion`. Colour is never the only signal.

## 9. The user sees the local time and the selected language

Show each time in the time zone of the user with `useDateFormat`. Send each
text through `t()`. A time in the time zone of the server is wrong for most
users.

The rules are in [i18n.md](i18n.md). Weblate supplies the translations.

## 10. One way for one job

Use the shared component, the shared icon set, and the page width of the
page type. Do not make a second way for a job that has one. Two ways look
different, act differently, and both need fixes.

- The shared components are in [ui.md](ui.md). The icons come from
  `icons.ts` only (ADR [0013](../adr/0013-one-icon-set.md)).
- The page width comes from the type of the page (ADR
  [0002](../adr/0002-page-widths-by-type.md)).
- The brand background `.patterned` and `PageHeader hero` are only for the
  brand areas ([styles.md](styles.md)).

## 11. The voice of the UI is direct and calm

The UI text is the voice of the product. Write it short, plain, and calm.
Tell the user what happened and what to do next. A calm text keeps the
trust of the user when something fails. The UI text itself is not STE.

- Do not use exclamation marks, "Oops", or "Sorry". Do not use "please" in
  errors and instructions.
- Speak to the user as "you". Speak about the product by its name or as
  "we" when it is at fault.
- An error tells the next step. An empty state tells how to fill it. A
  confirmation tells the result.
- Name things as the UI names them elsewhere. Use the `ui.*` keys for the
  common words ([i18n.md](i18n.md)).

| Write                                                                              | Do not write                      |
| ---------------------------------------------------------------------------------- | --------------------------------- |
| Could not reach the server. Check your connection and try again.                   | Oops! Something went wrong!       |
| Something went wrong on our side. Try again later.                                 | Error 500.                        |
| Your storage is full. Delete some files and try again.                             | Upload failed.                    |
| No runs yet. Run it now, or turn it on for its triggers.                           | No data.                          |
| Delete this note? {title} is deleted for good, for everyone it is shared with too. | Are you sure?                     |
| Wrong username or password.                                                        | Sorry, we could not log you in :( |

## 12. Privacy is the default

Collect visitor data only after consent. Send error reports and statistics
only to the services of the project. Do not keep the data of a user after
the session ends. The user must trust the product with their data.

- The consent rules are in [privacy.md](privacy.md).
- Each session has its own cache and its own state (ADR
  [0010](../adr/0010-all-api-through-query.md)).

## Add a principle

If a review finds a decision that the UI makes again and again, and no
principle names it, add it to this file. Write the rule, the reason, and
the files that implement it. If the decision is large, add an ADR too.
