# Goldfish Review Report — Stage 9 (Implementation Readiness Test)

**Target:** `docs/designs/agatha-personal-finance.md` (`Lines 227–341`, `## Detailed Implementation Plan`)  
**Standard:** `implementation-readiness-standard.md`  
**GoldfishContext:** `concepts_brief.md`

## Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-implementation-readiness` | completed |
| `egm-codebase-details` | completed |
| `egm-style` | completed |

**Overall Verdict:** **FAIL (Not Implementation-Ready)** — 8 deduplicated Blockers, 6 Majors, and 5 Nits must be resolved or explicitly accepted before implementation.

---

## Prioritized Findings (Blockers -> Majors -> Nits)

### 🔴 Blockers

#### 1. `sharp` Prebuilt Binaries on Windows Cannot Decode HEIC — Severity: Blocker (`cd-1-1`)
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 235, 290, 306
* **Discrepancy Description:** Line 290 requires `src/storage/receipts.ts` to validate HEIC and convert images to WebP via `sharp`. Official prebuilt `sharp` / `@img/sharp-libvips` binaries on Windows exclude HEVC/HEIC decoding for patent-licensing reasons, causing runtime crashes on default iPhone photos via `POST /api/capture`. Upload size limits, WebP dimensions/quality, and magic-byte verification are also unspecified.
* **Rationale & Recommendation:** Choose one path explicitly: (a) add a JS/WASM HEIC pre-decoder (`heic-convert` or `heic-decode`) before `sharp`, or (b) restrict accepted MIME types to `image/jpeg`, `image/png`, `image/webp`, and `application/pdf` and require an iOS Shortcut "Convert Image to JPEG" step before `POST /api/capture`. Specify max upload size (e.g., `10 MB`), WebP max edge/quality (`1600px`, quality `80`), and magic-byte validation.

#### 2. Non-Existent `bun:sqlite` `.backup()` Method & Missing Runtime Migration Runner — Severity: Blocker (`cd-1-3`)
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 235, 239, 282–283, 291, 306
* **Discrepancy Description:** Line 291 specifies atomic SQLite `.backup` snapshots, but `bun:sqlite`'s `Database` class exposes no `.backup()` method. In addition, neither `src/db/client.ts` nor `src/server/index.ts` invokes Drizzle's runtime migrator, so tables will not be created on a fresh SQLite file.
* **Rationale & Recommendation:** Use `db.run("VACUUM INTO ?", [freshTimestampedPath])` in `src/storage/backup.ts` (with retention count and archive format specified), and call `migrate(db, { migrationsFolder: "./drizzle" })` from `drizzle-orm/bun-sqlite/migrator` during `src/db/client.ts` initialization before integrity checks and seeding.

#### 3. Missing `@types/bun` and Vite `@/` Path Alias Wiring — Severity: Blocker (`cd-1-2`)
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 235–237, 283, 321–329, 335
* **Discrepancy Description:** `package.json` omits `@types/bun`, which breaks `tsc --noEmit` on `bun:sqlite` and `bun:test` imports. `vite.config.ts` omits `resolve.alias` for `@/` even though Vite does not read `tsconfig.json` `paths` automatically, breaking Aceternity UI `@/components/ui/...` imports.
* **Rationale & Recommendation:** Add `@types/bun` to `devDependencies`, pin `tsconfig.json` (`jsx: "react-jsx"`, `noEmit: true`, `paths: { "@/*": ["./src/web/*"] }`), and configure `resolve.alias["@"] = path.resolve(__dirname, "./src/web")` in `vite.config.ts`.

#### 4. Missing Incremental Phasing & Per-Phase Checkpoints — Severity: Blocker (`ir-1-1` / `cd-1-6`)
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Lines 227–338
* **Discrepancy Description:** The plan is a flat 14-item file list with a single end-of-project Verification Plan, violating the standard's Phasing & Checkpoints requirement that each incremental phase leave the codebase buildable and testable.
* **Rationale & Recommendation:** Partition the work into 4 sequential phases with explicit build/test gates after each phase: Phase 1 (Scaffold + `src/core/` + `tests/core/`), Phase 2 (`src/db/` + `drizzle/` + `src/storage/` + `src/services/` + `tests/services/`), Phase 3 (`src/server/` + `src/mcp/` + `tests/server/`), Phase 4 (`src/web/` SPA + `tests/e2e/`).

#### 5. Missing Concrete Database Schema, Transfer Representation & `baseLedgerRevision` Source — Severity: Blocker (`ir-1-4` / `cd-1-4`)
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Lines 278–285, 297, 299
* **Discrepancy Description:** Line 282 names 9 tables without columns, SQLite types, primary key strategy, nullability, foreign key actions, or indexes. Two critical modeling rules are unspecified: how zero-sum two-leg `Transfer` entries are stored (`transfer_group_id` vs. single row with `from/to`), and where the monotonic `baseLedgerRevision` counter lives and increments.
* **Rationale & Recommendation:** Document column-level definitions for all 9 tables (plus a singleton `ledger_meta` revision counter or `MAX(id)` source), lock two-row `transfer_group_id` storage for `Transfer` legs, and specify the exact JSON schema and defaults for `data/seed.config.json`.

#### 6. Underspecified & Inconsistent HTTP REST API, MCP Tool, and Error Contracts — Severity: Blocker (`ir-1-5` / `cd-1-5` / `st-1-4`)
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** Lines 276, 298–299, 306–307, 337
* **Discrepancy Description:** Line 306 omits HTTP methods, request/response schemas, error codes (`400/401/403/404/409/413/415`), `/api/proposals/:id/approve` & `/reject` (tested on line 337), `GET /api/receipts/:id`, and account/template update routes (needed for Open Question 1 onboarding config). It also uses wildcard `/api/ai/read/*`, mixes camelCase (`getCycleSummary`) with snake_case (`get_cycle_summary`), and gives no concrete enforcement rule for the `<= 4,000` token cap.
* **Rationale & Recommendation:** Add an explicit HTTP route table and MCP tool catalog with exact methods/names, Zod schema names, status codes, error JSON shape, and deterministic payload-cap rules (e.g., max page size + `<= 14,000` character truncation guard).

#### 7. Ambiguous File Globs & Omitted Required Files in Target Allowlist — Severity: Blocker (`ir-1-2` / `cd-1-7` / `st-1-3`)
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** Lines 235, 284, 309–319, 321–330, 336–337
* **Discrepancy Description:** `src/web/pages/*.tsx` and `tests/*/*.test.ts` use globs despite known filenames; `src/web/components/ui/*` leaves Aceternity component selection to the implementer; `src/web/main.tsx` is listed on line 309 but omitted from `Proposed Changes`; and required files (`biome.json`, `bunfig.toml`, `data/seed.config.example.json`, `tests/helpers/test-env.ts`, `tests/e2e/mcp-http-roundtrip.test.ts`) are absent from the allowlist.
* **Rationale & Recommendation:** Replace all non-generated globs with exact repository-relative paths, enumerate the exact Aceternity UI components to pull (and configure `components.json` for Tailwind v4 + `"rsc": false`), describe `src/web/main.tsx`, and add all missing config/seed/test files.

#### 8. Unresolved Linter Choice (`@biomejs/biome` or `eslint`) — Severity: Blocker (`ir-1-3` / `cd-1-7` / `st-1-1`)
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`, `egm-style`
* **Affected Scope:** Lines 235, 335
* **Discrepancy Description:** Offering `@biomejs/biome` or `eslint` violates the Zero-Decision Rule and leaves linting config undefined.
* **Rationale & Recommendation:** Lock `@biomejs/biome` with an explicit `biome.json` file and exact `bun run lint` (`biome check src tests`) script.

---

### 🟡 Majors

#### 9. `AuthGuard` Loopback Bypass Hazard Behind Local Tunnels (`cloudflared` / Tailscale) — Severity: Major (`ir-1-M2` / `cd-1-9`)
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Lines 240, 305, 329
* **Discrepancy Description:** Local tunnel daemons (`cloudflared`, Tailscale Serve) connect to Bun from `127.0.0.1`. A naive socket-IP loopback bypass allows unauthenticated tunneled requests through `AuthGuard`.
* **Rationale & Recommendation:** Require constant-time (`crypto.timingSafeEqual`) `Authorization: Bearer <AGATHA_CAPTURE_TOKEN>` unconditionally on `POST /api/capture` (failing closed if unset), and require auth on all other `/api/*` routes whenever proxy/tunnel headers (`CF-Connecting-IP`, `X-Forwarded-For`, `Forwarded`) or non-loopback `Host`/`Origin` headers are present.

#### 10. Underspecified Core Formulas, Pay-Cycle Date Windows & Leak Thresholds — Severity: Major (`ir-1-M1` / `cd-1-8`)
* **Reviewer Lens:** `egm-implementation-readiness`, `egm-codebase-details`
* **Affected Scope:** Lines 246–272
* **Discrepancy Description:** Missing exact rules for: inclusive `Q15`/`Q30` date windows (`15–29` vs. `1–15`), Panama holiday vs. weekend-only shift rule, `allocateEvenly` remainder distribution, `CycleObligation` transition predicates, Dec 15 shortfall clamping when deposit `< Q15 + Q30`, credit card `2%` principal base + pre-15th warning lead days, and leak-signal thresholds.
* **Rationale & Recommendation:** Specify each formula, inclusive date window, and threshold explicitly in Items 2–7.

#### 11. `ProposalService` Isolation (`BEGIN IMMEDIATE`), Idempotency & Stale-Revision Recovery — Severity: Major (`cd-1-10`)
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 297, 299, 328
* **Discrepancy Description:** Proposal approval lacks `BEGIN IMMEDIATE` SQLite transaction isolation (risking TOCTOU races in WAL mode), exact duplicate `idempotencyKey` responses (`200` identical vs. `409` mismatch), and a recovery flow when approving Proposal A makes pending Proposal B stale (`409 STALE_REVISION` with refreshed diff preview).
* **Rationale & Recommendation:** Specify `BEGIN IMMEDIATE`, exact `200`/`409` idempotency semantics, and stale-revision refresh + re-approval flow.

#### 12. Missing Baseline Seed Table & Complete Test Case Enumeration — Severity: Major (`ir-1-M3` / `ir-1-M5`)
* **Reviewer Lens:** `egm-implementation-readiness`
* **Affected Scope:** Lines 284, 321–337
* **Discrepancy Description:** Line 326 asserts exact totals (`$430.34 -> $103.66` and `$388.49 -> $145.51`) without itemizing every Q15/Q30 baseline template in Item 9; test bullets summarize topics without naming concrete happy-path and edge-case assertions; and `bun test --coverage` does not enforce `>= 90%` unless `coverageThreshold = 0.9` is configured in `bunfig.toml`.
* **Rationale & Recommendation:** Add the exact Q15/Q30 baseline template table, enumerate concrete happy-path/edge-case tests per file, and add `bunfig.toml` with `coverageThreshold = 0.9`.

#### 13. File-to-Symbol & Script Reference Mismatches — Severity: Major (`st-1-2` / `st-1-4`)
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** Lines 235, 293, 298, 307, 335
* **Discrepancy Description:** `src/services/query-projection-service.ts` mismatches symbol `QueryAndProjectionService`; Verification Plan runs `bunx tsc --noEmit` directly instead of `bun run typecheck`.
* **Rationale & Recommendation:** Align filename/symbol (`query-projection-service.ts` / `QueryProjectionService` or `query-and-projection-service.ts`) and invoke `bun run typecheck` on line 335.

#### 14. Hardcoded `data/` Paths Instead of `AGATHA_DATA_DIR` & Missing Backup Cadence — Severity: Major (`st-1-5` / `ir-1-M4`)
* **Reviewer Lens:** `egm-style`, `egm-implementation-readiness`
* **Affected Scope:** Lines 240, 284, 290–291
* **Discrepancy Description:** Lines 284 and 290–291 hardcode `data/` instead of referencing `AGATHA_DATA_DIR`, and `backup.ts` omits schedule interval, archive format, and retention count.
* **Rationale & Recommendation:** Use `$AGATHA_DATA_DIR` consistently and specify exact backup schedule, format, and retention count.

---

### 🟢 Nits

#### 15. Injectable Clock for Deterministic `America/Panama` Tests — Severity: Nit (`cd-1-12`)
* **Reviewer Lens:** `egm-codebase-details`
* **Affected Scope:** Lines 251, 325
* **Rationale & Recommendation:** Pass an explicit `now: Date` / `today: CivilDate` parameter into `calendar.ts` and `QueryProjectionService` so evening UTC-rollover and leap-year tests never depend on host clock/timezone.

#### 16. Concurrent Dev Scripts, SPA Fallback & Routing Mechanism — Severity: Nit (`cd-1-13` / `ir-1-N1`)
* **Reviewer Lens:** `egm-codebase-details`, `egm-implementation-readiness`
* **Affected Scope:** Lines 235, 306, 315, 333
* **Rationale & Recommendation:** Clarify `dev:server`/`dev:web` scripts, add a `seed` script, specify `dist/web` as Vite `build.outDir` with SPA fallback excluding `/api/*`, and state that `App.tsx` uses lightweight React state/hash navigation (no extra router dependency).

#### 17. Style & Terminology Cleanup — Severity: Nit (`st-1-N1` through `st-1-N5`)
* **Reviewer Lens:** `egm-style`
* **Affected Scope:** Lines 236–337
* **Rationale & Recommendation:** Remove decorative adverbs/filler (`identically`, `dynamic`, `project estimated`, `restrained`), standardize terminology (`daily Free Cash allowance`, `cycle`, `credit card`, `mobile capture entries`, `2% monthly`), fix imperative voice fragments (lines 246, 256), label numeric operands on line 326, and rename line 337 to `End-to-End Tests:`.
