# Agatha — Agent Instructions

Agatha is a local-first personal finance app for Panama's semi-monthly pay cycle (`Q15`/`Q30`, USD/PAB 1:1).

## Invariants
- SQLite runs on `bun:sqlite` (WAL, `PRAGMA foreign_keys = ON`) through `drizzle-orm/bun-sqlite`. `better-sqlite3` and `db.backup()` are not used under Bun, so atomic backups use `VACUUM INTO ?`.
- `src/core/` stays pure (no I/O, DB or React imports) so the money logic is testable in isolation. Amounts are integer cents (`Cents`) to avoid float rounding; civil dates are `YYYY-MM-DD` in `America/Panama` (UTC-5, no DST).
- Ledger entries (`Income`, `RealExpense`, `Transfer`, `ReconciliationAdjustment`) are never edited. Every operation is sealed in the `ledger_commits` hash chain; the only removal is `LedgerHistory` deleting whole commits (permanent, after a backup) and re-chaining. A `Transfer` stores two zero-sum legs sharing `transfer_group_id`. Free Cash and the Dec 15 `$534.00` quarantine are computed projections, never stored.
- `POST /api/capture` always requires a timing-safe `Authorization: Bearer <AGATHA_CAPTURE_TOKEN>`. Requests with proxy or tunnel headers (`CF-Connecting-IP`, `X-Forwarded-For`, `Forwarded`, `Tailscale-User-Login`) or a non-loopback `Host`/`Origin` need it too, because the server may be reached through a tunnel (`src/server/auth-guard.ts`).
- Receipts (`src/storage/receipts.ts`) are validated by magic bytes (JPEG, PNG, WebP, PDF), max 10 MB, and images are downscaled to WebP (1600px, quality 80) with `sharp`. Windows `sharp` binaries have no HEIC.
- AI clients never change balances directly: they read bounded summaries (≤ 4,000 tokens, PII redacted for cloud profiles) and submit Zod-validated proposals to `mutation_proposals` for human approval. The in-app chat stages category renames and recategorization as one `update_categories` proposal (`propose_category_changes`) and account or bank changes as one `update_accounts` proposal (`propose_account_changes`); each shows Approve/Reject in the chat and in Notifications.

- `POST /api/database/wipe` (`src/services/database-wipe.ts`) deletes every record, receipt and Agatha backup on request; `system.emptied` then stops the startup seed. It is never exposed to MCP or the AI chat.
- A new installation starts empty (`system.emptied`) unless `data/seed.config.json` exists or the database already has accounts. While there are no accounts the UI shows `Onboarding` (`src/web/components/organisms/onboarding/`); it keeps its step in `localStorage` (`agatha.onboarding`) and stays up until it finishes. Forms create missing accounts, cards, banks and categories from their selects; screens that list them subscribe with `useCatalogRefresh`.

## UI
- Plain shadcn/ui on Base UI (`components.json`), no third-party registries. Check the `@shadcn` registry (shadcn MCP or `bunx --bun shadcn@latest search @shadcn -q "<term>"`) before building a component, and add it with `bunx --bun shadcn@latest add <name>`. Base UI triggers use `render`, not `asChild`.
- Mobile first: controls in `components/ui/` are 44px on mobile and 40px from `md` (small 40/32px, menu items 44/36px). Keep that scale; a class override of a control height needs its `md:` counterpart too.
- Tables use the Data Table pattern (TanStack Table), navigation the shadcn Sidebar, create and edit flows a `Dialog`, destructive confirmations an `AlertDialog`.
- Use semantic tokens (`bg-background`, `text-muted-foreground`, `bg-primary`). Dark mode is the `.dark` class, set by the inline script in `index.html` and `src/web/lib/theme.ts` from `general.theme` (`system` follows the OS). Respect `prefers-reduced-motion`; financial tables stay dense with `tabular-nums`.
- UI animation uses `motion` (`motion/react`), wrapped in `MotionConfig reducedMotion="user"` by `AppShell`. Animate Base UI popups with `AnimatePresence`, `keepMounted` on the `Portal` and `render={<motion.div />}` on the `Popup`.
- ui-sdk (`@ui-sdk/react`, `@ui-sdk/core`) works alongside shadcn: shadcn stays the first choice, and ui-sdk covers components or behaviors the `@shadcn` registry does not ship. Style its parts like shadcn ones, with Tailwind on their `data-slot` and state attributes and semantic tokens, not `@ui-sdk/core/web.css`. Before using it, follow the `ui-sdk` skill if it is installed and read `node_modules/@ui-sdk/react/docs/llms.txt`. To build a new component, also search `node_modules/@ui-sdk/react/docs/core.md` by heading and read `rendering.md` next to it.

## Repo
- `scripts/check.sh` runs `bun test`, `bun run typecheck` and `bun run lint`; the Stop hook runs it when the working tree changed. `bun run build` is the slower production build.
