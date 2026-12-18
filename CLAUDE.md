# Agatha — Agent Instructions

## Project Overview
Agatha is a local-first TypeScript personal finance system tailored to Panama semi-monthly (`Q15`/`Q30`, USD/PAB 1:1) cash-flow management.

## EGM Artifact Directory
EGM artifact directory: docs/egm

## Architecture & Invariants
- **Runtime & DB:** Bun (`bun:sqlite` in WAL mode + `PRAGMA foreign_keys = ON`) + Drizzle ORM (`drizzle-orm/bun-sqlite`). Never use `better-sqlite3` or `db.backup()` (use `VACUUM INTO ?` for atomic SQLite backups).
- **Pure Core (`src/core/`):** Zero I/O, zero DB, zero React imports. All monetary amounts use integer cents (`Cents`); all civil dates use `YYYY-MM-DD` in `America/Panama` (`UTC-5`, no DST).
- **Accounting Separation:** Physical ledger entries (`Income`, `RealExpense`, `Transfer`, `ReconciliationAdjustment`) are append-only; `Transfer` entries always store two zero-sum legs sharing `transfer_group_id`. Virtual reservations (Free Cash, Dec 15 `$534.00` quarantine) are read-only deterministic projections.
- **Security (`src/server/auth-guard.ts`):** `POST /api/capture` unconditionally requires a timing-safe `Authorization: Bearer <AGATHA_CAPTURE_TOKEN>`. Requests carrying proxy/tunnel headers (`CF-Connecting-IP`, `X-Forwarded-For`, `Forwarded`, `Tailscale-User-Login`) or non-loopback `Host`/`Origin` require Bearer auth.
- **Receipts (`src/storage/receipts.ts`):** Validate by magic bytes (JPEG, PNG, WebP, PDF), max 10 MB, downscale images to WebP (max 1600px, quality 80) via `sharp`. Windows prebuilt `sharp` binaries exclude HEIC.
- **AI Boundary:** External AI clients read bounded summaries (`<= 4,000` tokens, PII redacted by default for cloud profiles) and submit Zod-validated proposals to `mutation_proposals` (`src/services/proposal-service.ts` / `src/mcp/server.ts`). Never mutate balances directly without human approval. In the in-app chat, category renames and recategorization are staged as one `update_categories` proposal (`propose_category_changes`); account and bank creation or edits are staged as one `update_accounts` proposal (`propose_account_changes`); the chat never gets direct category, account or bank writes, and every staged proposal shows Approve/Reject in the chat and in Notifications.
- **Frontend (`src/web/`):** React + Vite + Tailwind CSS v4 + shadcn/ui (`components.json`, `@/*` -> `./src/web/*`). Respect `prefers-reduced-motion` and keep financial tables dense with `tabular-nums`.

## UI Components (shadcn, Base UI)
- UI is built with shadcn/ui on Base UI (`components.json`: style `base-nova`, preset `b1e5wCMQ6M`, icons `lucide`). Only plain shadcn: no third-party registries (no Aceternity, no Kibo UI).
- The `shadcn` MCP server (`.mcp.json`) browses the `@shadcn` registry. Docs: https://ui.shadcn.com/docs/mcp
- Before building or changing any UI piece, search the registry first: shadcn MCP tools, or `bunx --bun shadcn@latest search @shadcn -q "<term>"`, `bunx --bun shadcn@latest docs <component>` and `bunx --bun shadcn@latest view @shadcn/<name>`.
- Install with `bunx --bun shadcn@latest add <name>`; components land in `src/web/components/ui/`. Base UI triggers use `render`, not `asChild`.
- Tabular data uses the Data Table pattern (TanStack Table on top of `table`), never a bare `Table`: https://ui.shadcn.com/docs/components/base/data-table
- Navigation uses the shadcn Sidebar: https://ui.shadcn.com/docs/components/base/sidebar
- Create and edit flows open in a `Dialog`; destructive confirmations use `AlertDialog`.
- Use semantic tokens (`bg-background`, `text-muted-foreground`, `bg-primary`); dark mode is the `.dark` class, kept in sync with the OS by the inline script in `index.html`.

## Git & Directory Rules
- Always keep `odd/`, `docs/design/`, `docs/designs/`, and `docs/egm/` gitignored.
- Use Conventional Commits without AI attribution or `Co-Authored-By`.

## Verification Commands
```bash
bun test                  # Unit, service, server, and E2E tests
bun run typecheck         # tsc --noEmit
bun run lint              # biome check src tests
bun run build             # Vite production SPA + typecheck
```
