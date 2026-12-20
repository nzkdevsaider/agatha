# Agatha — Agent Instructions

Agatha is a local-first personal finance app for Panama's semi-monthly pay cycle (`Q15`/`Q30`, USD/PAB 1:1).

## Invariants
- SQLite runs on `bun:sqlite` (WAL, `PRAGMA foreign_keys = ON`) through `drizzle-orm/bun-sqlite`. `better-sqlite3` and `db.backup()` are not used under Bun, so atomic backups use `VACUUM INTO ?`.
- `src/core/` stays pure (no I/O, DB or React imports) so the money logic is testable in isolation. Amounts are integer cents (`Cents`) to avoid float rounding; civil dates are `YYYY-MM-DD` in `America/Panama` (UTC-5, no DST).
- Ledger entries (`Income`, `RealExpense`, `Transfer`, `ReconciliationAdjustment`) are append-only so history can always be reconciled. A `Transfer` stores two zero-sum legs sharing `transfer_group_id`. Free Cash and the Dec 15 `$534.00` quarantine are computed projections, never stored.
- `POST /api/capture` always requires a timing-safe `Authorization: Bearer <AGATHA_CAPTURE_TOKEN>`. Requests with proxy or tunnel headers (`CF-Connecting-IP`, `X-Forwarded-For`, `Forwarded`, `Tailscale-User-Login`) or a non-loopback `Host`/`Origin` need it too, because the server may be reached through a tunnel (`src/server/auth-guard.ts`).
- Receipts (`src/storage/receipts.ts`) are validated by magic bytes (JPEG, PNG, WebP, PDF), max 10 MB, and images are downscaled to WebP (1600px, quality 80) with `sharp`. Windows `sharp` binaries have no HEIC.
- AI clients never change balances directly: they read bounded summaries (≤ 4,000 tokens, PII redacted for cloud profiles) and submit Zod-validated proposals to `mutation_proposals` for human approval. The in-app chat stages category renames and recategorization as one `update_categories` proposal (`propose_category_changes`) and account or bank changes as one `update_accounts` proposal (`propose_account_changes`); each shows Approve/Reject in the chat and in Notifications.

## UI
- Plain shadcn/ui on Base UI (`components.json`), no third-party registries. Check the `@shadcn` registry (shadcn MCP or `bunx --bun shadcn@latest search @shadcn -q "<term>"`) before building a component, and add it with `bunx --bun shadcn@latest add <name>`. Base UI triggers use `render`, not `asChild`.
- Tables use the Data Table pattern (TanStack Table), navigation the shadcn Sidebar, create and edit flows a `Dialog`, destructive confirmations an `AlertDialog`.
- Use semantic tokens (`bg-background`, `text-muted-foreground`, `bg-primary`). Dark mode is the `.dark` class, synced with the OS by the inline script in `index.html`. Respect `prefers-reduced-motion`; financial tables stay dense with `tabular-nums`.
- UI animation uses `motion` (`motion/react`), wrapped in `MotionConfig reducedMotion="user"` by `AppShell`. Animate Base UI popups with `AnimatePresence`, `keepMounted` on the `Portal` and `render={<motion.div />}` on the `Popup`.

## Repo
- Keep `odd/`, `docs/design/`, `docs/designs/` and `docs/egm/` gitignored. EGM artifacts go in `docs/egm`.
- Conventional Commits, without AI attribution or `Co-Authored-By`.
- `scripts/check.sh` runs `bun test`, `bun run typecheck` and `bun run lint`; the Stop hook runs it when the working tree changed. `bun run build` is the slower production build.
