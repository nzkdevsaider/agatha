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
