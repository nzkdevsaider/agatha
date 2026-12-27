# Agatha design rules

Rules for system screens: every page a person works in. The primitives below are live in Storybook under `Templates` and `Molecules`. Use them; do not rebuild them inside a page.

## Anatomy of a screen

1. `ScreenTemplate`: title, main figure, actions, error, loading and empty states.
2. Filters.
3. A table (`DataTable`).

Dialogs are siblings of the template, never its children, so they also work while the screen is empty.

No card around a table. No card inside a card.

## Primitives

| Need | Use |
| --- | --- |
| The page frame | `components/templates/ScreenTemplate` |
| Loading data for a screen | `hooks/use-resource` (module-level or `useCallback` fetcher) |
| A table | `components/organisms/data-table` with `SortableHeader` |
| The first column: name, badges, secondary lines | `components/molecules/PrimaryCell` and `CellDetail` |
| The per-row menu | `components/molecules/RowActions` |
| A destructive confirmation | `components/molecules/ConfirmDialog` |
| One or two filters | `components/molecules/FilterSelect`, `BankFilter`, inline |
| Three or more filters | `components/molecules/FilterBar` |
| Create and edit | `ui/dialog` |

## Header

- One main figure, and only when it is real data (a balance, a total, a count). No figure is better than an invented one.
- One primary action. The others are `variant="outline"`.

## Tables

- One fact per column. No meta strings joined with middle dots.
- Amounts and counts: `meta: { align: "end" }`.
- Hide secondary columns with `meta.className` (`hidden md:table-cell`) and repeat those facts in `PrimaryCell` with the matching `md:hidden`.

## Layout

- Second-level content of a screen goes in `ui/tabs`, not in stacked sections.
- No eyebrows, no tracked capitals.

## Hierarchy

- Each screen has one bright spot: the figure or the rows that need action. Everything else stays quiet.
- On the dashboard, free cash is the only large figure.
- One solid (primary) button per view. Row actions are `outline` or `ghost`.

## Status and color

- A badge marks an exception. The normal state (active, ok, upcoming) has no badge.
- `destructive`: overdue or failed. `warning`: due today or in grace. `secondary`: done. `outline`: inactive.
- Never the solid primary color on a badge. Color is never the only signal.
- A fact that is identical on every row is not shown on the row.

## Spacing and type

- Spacing steps: 4, 8, 12, 16, 24, 32 px. Inside a group 8 or less; between groups 16 or more.
- Icons and text of consecutive rows align on the same left edge.
- Weight 500 for titles, 600 for figures. No text under `text-xs`, except compact chart axes.
- Secondary text is `text-muted-foreground`, never lowered with opacity.

## Copy

- Sentence case. No em dashes, no middle dots. Separate facts with space, or a comma inside one string.
- A lone dash for an empty value is fine.
- No subtitle that repeats the title. Never show internal IDs.
- Voice: relaxed and friendly, like a sharp friend who handles money well. Spanish uses `tú`, never `usted` or voseo. English uses contractions.
- Short sentences, everyday words. A bit of spark ("Ups", "Listo") in empty states, success and small errors, at most once per screen.
- Errors still say what failed and what to do: "Ups, no se guardó la cuenta. Intenta de nuevo."
- Money, deletions and security stay literal: a destructive dialog names what is lost, with no jokes.
- No emojis, no exclamation stacks. Button labels stay short verbs. Neutral vocabulary, no regional slang.

## Banned

- Gradients, glow, decorative blobs, sparkle or emoji icons (AI is `AstroidIcon`).
- A tinted square behind a row or navigation icon.
- Decorative dots, sparklines without a readable comparison, breadcrumbs.
- Cards in cards. Cards are only for movable dashboard widgets and self-contained notifications.

## Before you ship a screen

- Cover the logo: could this screen belong to any other app? Then change it.
- Check light, dark, 375 px and 200% zoom.

## Always

- Controls are 44px on mobile and 40px from `md`.
- Semantic tokens only (`bg-background`, `text-muted-foreground`).
- Four states: loading, empty, error, data.
- Private mode: names and numbers go through `secret` and `money`.
- Every string goes through i18n, in `es` and `en`.
- Accent only for the primary action, selection and state. Motion only for state changes.

## New screen

```tsx
async function fetchBanks() {
  return (await api.getBanks()).items;
}

export function BanksPage() {
  const { t } = useI18n();
  const { data: banks, error, reload } = useResource(fetchBanks, t("banks.loadFailed"));

  return (
    <ScreenTemplate
      title={t("nav.banks")}
      actions={newButton}
      error={error}
      loading={banks === null}
      empty={banks?.length === 0 ? { icon: Building2, description: t("banks.emptyBody") } : null}
    >
      <DataTable columns={columns} data={banks ?? []} empty={null} />
    </ScreenTemplate>
  );
}
```

Register it in `src/web/modules/registry.ts`.
