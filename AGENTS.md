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
- **AI Boundary:** External AI clients read bounded summaries (`<= 4,000` tokens, PII redacted by default for cloud profiles) and submit Zod-validated proposals to `mutation_proposals` (`src/services/proposal-service.ts` / `src/mcp/server.ts`). Never mutate balances directly without human approval.
- **Frontend (`src/web/`):** React + Vite + Tailwind CSS v4 + Aceternity UI CLI (`components.json`, `@/*` -> `./src/web/*`). Respect `prefers-reduced-motion` and keep financial tables dense with `tabular-nums`.

## UI Components (Aceternity via shadcn MCP)
- The `shadcn` MCP server (`.mcp.json`) browses the `@aceternity` registry declared in `components.json`. Docs: https://ui.aceternity.com/docs/cli
- Before building or changing any UI piece, search the registry first: shadcn MCP tools (`search_items_in_registries`, `view_items_in_registries`, `get_item_examples_from_registries`) or `bunx shadcn@4.24.1 search @aceternity -q "<term>"` / `bunx shadcn@4.24.1 view @aceternity/<name>`.
- Install with `bunx shadcn@4.24.1 add @aceternity/<name>`; components land in `src/web/components/ui/`.
- Adopt a registry component only when it meets the UI rules (semantic color tokens, light and dark, `prefers-reduced-motion`, no decorative-only motion, labelled controls). Otherwise build it natively and state why in the commit.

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
