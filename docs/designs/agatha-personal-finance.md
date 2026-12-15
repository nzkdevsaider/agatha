# Agatha — Personal Finance Mission Control System

*   **Author:** Sebastián Morales
*   **Status:** Proposed
*   **Date:** 2026-12-15

--------------------------------------------------------------------------------

## Overview

Agatha is a local-first personal finance web application built for a single user in David, Chiriquí, Panama, operating on USD/PAB (1:1 parity) and a semi-monthly (`quincenal`) payroll schedule on the 15th and 30th. It replaces stateless AI chat tracking with a persistent financial ledger, receipt-backed bill verification, forward cash-flow visibility, and a supervised query/proposal interface that works across interchangeable AI models (Gemini and local LLMs).

## The Problem

Today, the user tracks all recurring obligations, pay cycles, balances, and spending rules exclusively inside ad-hoc Gemini chat conversations. That workflow fails in four concrete ways:

1. **Context Loss Across Sessions:** Historical balances, past payments, and spending decisions disappear or drift when chat threads reset or hit context limits.
2. **No Visual Decision Surface:** Without a dedicated dashboard, spotting which expenses are draining discretionary cash ("leaks"), verifying remaining daily runway (`~$6.91/day` in Q15, `~$9.70/day` in Q30), and forecasting next month's obligations require manual mental math.
3. **Unverified Bill Payments:** When utilities (electricity, internet), memberships (Smart Fit), or bank fees are paid, there is no persistent checklist linked to receipt proof, leaving uncertainty over whether a bill was already settled and what liquid cash actually remains.
4. **Calendar & Accounting Blind Spots:** Panamanian semi-monthly cycles create tight timing collisions—specifically a credit card payment due date on the 15th (the same day Q15 payroll arrives) followed by a statement closing date on the 17th, plus a consolidated December 15 vacation/13th-month (`Décimo`) payout that must fund a `$0.00` December 30 cycle. Treating savings transfers, debt payments, and seasonal reserves as ordinary expenses distorts cash-flow reality.

At the same time, the user wants to keep conversational AI as an assistant—able to inspect balances freely and propose actions—while ensuring deterministic financial math never depends on LLM arithmetic and while keeping full ownership of the application's visual identity and codebase in TypeScript.

## Goals

*   **Eliminate Chat-Driven State Loss:** Persist 100% of accounts, semi-monthly cycles, recurring obligations, transactions, and receipt files locally so financial history survives across sessions and days.
*   **Provide Honest Cash-Flow Visibility per Quincena:** Distinguish physical account balances from committed bills and quarantined reserves (such as the `$534.00` December 30 reserve) so the dashboard displays true "Safe-to-Spend" Free Cash and remaining daily allowance for the current cycle and upcoming cycles.
*   **Separate Income, Real Expenses, and Transfers:** Prevent savings contributions (`$40/quincena`), credit card payments (`$30/quincena`), and advance-payroll reserves from appearing as spending leaks, while recognizing credit card purchases as expenses when incurred.
*   **Guarantee Verifiable Bill Settlement:** Allow marking recurring bills and card fees (including debit annual membership in October and monthly fraud insurance on the 3rd) as paid with attached receipt proof and exact payment date, automatically updating liquid cash and cycle projections.
*   **Surface Credit Card & Leak Signals Early:** Model the credit card cycle (`18th–17th` closing window, due `15th` of the following cycle, `2%` monthly interest rate) with statement reconciliation adjustments and explicit leak indicators (overspent Free Cash, unexplained statement deltas, rising bill amounts, and payments missing receipts).
*   **Enable Safe, Model-Agnostic AI Assistance:** Allow Gemini or local LLMs to read pre-computed financial summaries freely while routing every state-changing action through explicit user approval before committing.
*   **Preserve User Ownership of Code & UI:** Keep the system simple enough for a TypeScript/Excel-literate owner to read, adapt, and style visually without coupling v1 delivery to external SaaS or Storybook tooling.

## Non-Goals

*   **Automatic Panama Bank Sync or Screen Scraping:** Official open banking APIs are unavailable locally; v1 relies on manual/assisted entry and receipt attachment (leaving import interfaces extensible for later).
*   **Storybook Component Library Documentation:** Deferred out of v1 so component documentation work does not delay shipping the core financial workflow; visual identity is implemented directly in the app.
*   **Public Multi-User Cloud Hosting on Day 1:** Public deployment on `saider.dev` and multi-tenant auth are out of scope for initial v1 local PC operation, though persistence and auth boundaries must avoid blocking later private iOS access.
*   **Exact Bank-Cent Interest Replication Without Reconciliation:** Because local banks apply proprietary daily-average-balance, day-count, and 7% ITBMS rules, v1 will estimate interest deterministically and reconcile against monthly statements rather than attempting exact bank-formula cloning.
*   **Autonomous AI Writes:** AI models will never mutate balances, schedules, or accounts directly without explicit human confirmation.
*   **Multi-Currency Accounting:** Only USD/PAB (1:1 parity) is supported.

## Open Questions

*   **Question 1 (Configurable Debit Fraud Insurance Amount):** What default dollar figure should be seeded during initial setup for the monthly debit card fraud insurance charged on the 3rd of each month? *(Left user-configurable during onboarding setup rather than hardcoded.)*

## Critical User Journeys (CUJs)

### CUJ 1: Semi-Monthly Bill Payment & Receipt Verification

*   **Given:** The current pay cycle (`YYYY-MM-Q15` or `YYYY-MM-Q30`) has pre-staged recurring obligations (e.g., `$310.00` household/rent, `$28.88` Smart Fit, `$13.96` internet, `$7.50` electricity, or the day-3 debit fraud insurance) and Checking holds deposited payroll funds.
*   **When:** The user pays a bill (such as electricity at `$9.10` instead of the `$7.50` baseline), marks the obligation as paid with the civil payment date, enters the actual amount, and attaches the receipt file.
*   **Then:** The system records a `RealExpense` transaction in integer cents, stores the receipt with integrity metadata, reduces Checking balance and remaining cycle Free Cash by the actual `$9.10` paid, updates daily allowance across remaining cycle days, and marks the obligation `Paid (With Proof)` while flagging the `+$1.60` utility variance.

### CUJ 2: December Consolidated Payroll Quarantine & Décimo Surplus

*   **Given:** The user has an active December Q15 cycle configured with a carryover reserve rule for the `$0.00` December 30 payday.
*   **When:** The user records the consolidated December 15 deposit (`~$1,418.00–$1,439.00` covering Q15 pay, Q30 advance vacation pay, and the 3rd Décimo installment).
*   **Then:** Physical Checking reflects the full deposit, while the virtual reservation layer automatically quarantines `$534.00` for December 30 commitments, allocates `$534.00` to December 15 commitments, and isolates only the remaining `~$350.00–$371.00` Décimo as true surplus—displaying an accelerated credit card principal payment suggestion rather than inflating December 15 Free Cash.

### CUJ 3: Credit Card Spending, Same-Day Due Date, & Statement Reconciliation

*   **Given:** A Credit Card account configured with a `$912.32` baseline balance, `2%` monthly interest rate, closing date on the `17th`, and payment due date on the `15th` (colliding with Q15 payroll).
*   **When:** The user logs a card purchase mid-cycle, makes the `$30.00` Q15 card payment on the 15th, and later enters the actual bank statement closing total on the 17th.
*   **Then:** Purchases register as `RealExpense`s on transaction date (increasing card liability), the `$30.00` payment registers as a `Transfer` (reducing Checking and card debt without inflating expense leaks), the dashboard surfaces a same-day settlement warning ahead of the 15th, and reconciliation on the 17th posts an explicit `ReconciliationAdjustment` for the exact bank interest/ITBMS delta so future forecasts snap to ground truth.

### CUJ 4: AI-Assisted Financial Q&A & Supervised Entry

*   **Given:** An external AI client (Gemini or a local LLM) is connected to Agatha's read/proposal interface.
*   **When:** The user asks the AI *"Can I buy a $35 skincare item today or wait until the 30th?"* or asks it to log a receipt/expense from natural language.
*   **Then:** The AI queries bounded cycle/projection summaries (remaining Free Cash, days to next payday, quarantined funds) to answer using deterministic numbers without mutating data; if creating a transaction, it submits a typed proposal showing the exact before/after balance impact and waits for the user's explicit confirmation before any ledger change commits.

## Technical Plan (Architecture)

### 1. System Topology & Component Boundaries

Agatha runs as a local-first TypeScript application on the user's PC, split into four decoupled layers so the user can change the UI or swap AI clients without touching financial calculations:

```text
+---------------------------+     +-----------------------------------+
| Desktop Web UI            |     | iPhone (iOS Shortcut via Private  |
| React + Vite + Tailwind   |     | Tunnel: Tailscale/CF Access)      |
| + Aceternity UI           |     +-----------------+-----------------+
+-------------+-------------+                       |
              | HTTP (127.0.0.1)                    | HTTPS + Bearer Token
              v                                     v
+---------------------------------------------------------------------+
| Local Bun TypeScript Server & AuthGuard Middleware                  |
|  - HTTP REST API (/api/*) + Vite SPA - Separate Bun MCP (stdio/HTTP)|
+-------------+-------------------------------------+-----------------+
              |                                     |
              +------------------+------------------+
                                 |
                                 v
+---------------------------------------------------------------------+
| Shared QueryAndProjectionService & MutationProposal Gateway         |
|  - Read Path: bounded summaries (<= 4k tokens), leak & forecast API |
|  - Write Path: Zod-validated proposals + human-approved commit      |
+--------------------------------+------------------------------------+
                                 |
                                 v
+---------------------------------------------------------------------+
| Pure TypeScript Financial Core (core/ — zero I/O or UI deps)        |
|  - Integer cents (amountCents), America/Panama civil dates          |
|  - Semi-monthly Q15/Q30 engine, Dec 15 carryover quarantine         |
|  - Credit card 18th-17th cycle & 2%/mo interest estimator           |
+--------------------------------+------------------------------------+
                                 |
              +------------------+------------------+
              v                                     v
+---------------------------+     +-----------------------------------+
| SQLite (bun:sqlite, WAL)  |     | Local Receipt Store (receipts/)   |
|  - Accounts, Ledger,      |     |  - Content-addressed files:       |
|    Templates, Snapshots,  |     |    receipts/<sha256>.webp|pdf     |
|    Proposals, Audit Log   |     |  - Verified on startup            |
+---------------------------+     +-----------------------------------+
```

### 2. Persistence & Receipt Storage

*   **Local SQLite (WAL Mode on Bun):** Managed via `bun:sqlite` and ordered SQL migrations (`drizzle-orm/bun-sqlite`), avoiding native `node-gyp` compilation issues on Windows. All money fields store signed integer cents (`amountCents`) to prevent IEEE-754 rounding drift. Every civil date stores `YYYY-MM-DD` in `America/Panama` (`UTC-5`) alongside an explicit `payCycleId` (`YYYY-MM-Q15` or `YYYY-MM-Q30`), avoiding UTC midnight rollover bugs for evening expenses.
*   **Receipt Files on Disk:** Receipt images and PDFs are stored outside SQLite under `data/receipts/<sha256>.<ext>` (with images downscaled/re-encoded to WebP on ingest to keep backups small). SQLite stores `receiptId`, `sha256`, `mimeType`, `byteSize`, and `relativePath`.
*   **Backup & Integrity Checks:** On startup and scheduled intervals, the server runs `PRAGMA integrity_check`, verifies that every referenced receipt file exists on disk, and writes atomic SQLite `.backup` snapshots plus receipt archives to a user-configured backup directory.

### 3. Accounting Core & Two-Layer Domain Model

The pure `core/` package separates **physical account state** from **virtual cash-flow reservations**:

1.  **Physical Ledger Layer (Append-Only):**
    *   `accounts`: Checking/Visa Debit, Savings, and Credit Card, storing optional card metadata (`provider`, `bank`, `last4`, `dueDay`, `closingDay`, `monthlyInterestBps`).
    *   `transactions`: Immutable ledger entries typed as `Income`, `RealExpense`, `Transfer`, or `ReconciliationAdjustment`, recording both `occurredOn` (civil date) and `postedOn` (for credit card closing-window accuracy) plus a `payCycleId`.
    *   **Credit Card Rule:** Card purchases create a `RealExpense` on Checking/Expense analytics and increase the Credit Card liability on `occurredOn`. Paying the card (`$30.00/quincena`) and moving `$40.00` to Savings create `Transfer` entries (a debit leg and credit leg whose sum equals zero), preventing double-counting in spending leaks.
2.  **Virtual Reservation Layer (Read-Only Deterministic Projections):**
    *   **Semi-Monthly Calendar (`Q15` / `Q30`):** Clamps Q30 payday to `min(30, lastDayOfMonth)` (handling February 28/29). Daily Free Cash divides dynamically by `remainingDaysInCycle` rather than a fixed `15`.
    *   **Effective-Dated Recurring Templates -> Cycle Obligations:** Templates (`validFrom`, `validTo`, `expectedCents`, `assignedCycle`, `dueDay`) cover household/rent (`$310`), utilities, Smart Fit (`20th`), AI subscription, debit annual membership (`$32.00` in October), and monthly debit fraud insurance (`3rd`). Each cycle materializes `CycleObligation` instances tracking state transitions: `Upcoming` -> `Due` -> `PaidUnverified` -> `PaidWithProof` -> `Reconciled`.
    *   **Parameterized Carryover Quarantine (December Rule):** A configurable carryover rule on `YYYY-12-Q15` splits a consolidated deposit into: (a) Q15 cycle funding (`expectedQ15NetCents`), (b) a virtual `QuarantinedReserve` (`expectedQ30NetCents`, `$534.00`) locked until `YYYY-12-30` rollover, and (c) surplus (`actualDeposit - Q15 - Q30Reserve`) flagged for accelerated credit card principal paydown. `AvailableChecking = physicalCheckingBalance - quarantinedReserves - unpaidCycleObligations`.
    *   **Credit Card Cycle (`18th–17th` -> Due `15th`):** Maps transactions between the 18th and 17th to the statement closing on the 17th, due the 15th of the next month. Estimates monthly interest deterministically at `2%` monthly (`200` bps) on projected unpaid balance, surfaces a same-day clearing warning before the 15th payday/due collision, and provides a `StatementSnapshot` workflow on the 17th that posts a `ReconciliationAdjustment` for actual bank interest/ITBMS/fee variance.
    *   **Leak Detection Signals:** Deterministic flags computed in `core/`: (a) discretionary outflows exceeding cycle Free Cash, (b) positive statement reconciliation variance, (c) recurring bill actuals exceeding template baseline, and (d) paid obligations missing receipt proof.

### 4. Shared Query Service, Dual AI Interface & Mobile Capture

*   **Single Shared Service (`QueryAndProjectionService`):** The web UI, HTTP REST endpoints, and local MCP server all call the same TypeScript service so UI numbers and AI responses never diverge.
*   **AI Read Path (Bounded & Redactable):** Exposes read tools/endpoints (`getCycleSummary`, `getProjection`, `getLeakReport`, `queryTransactions`) returning pre-aggregated summaries capped at `<= 4,000` tokens per call so both Gemini and smaller local LLMs (8k–32k context) avoid context overflow. Cloud-facing profiles redact PII (`last4`, `bank`, `employer`) by default.
*   **AI & Mobile Write Path (`MutationProposal` Queue):** Neither AI clients nor mobile shortcuts write directly to `transactions`. Both submit Zod-validated proposals (`POST /api/proposals`, `POST /api/capture`, or MCP `propose_mutation`) stored in `mutation_proposals` (`pending | approved | rejected`, `idempotencyKey`, `baseLedgerRevision`, `modelId` or `captureSource`). Before approval, the server computes a deterministic before/after balance diff and checks for stale ledger revisions; explicit human confirmation executes the same commit path as manual UI forms and writes an `audit_events` record.
*   **Private Tunnel Capture Boundary (`AuthGuard`):** The server binds to `127.0.0.1` by default. When exposed through a private tunnel (Tailscale or Cloudflare Access) for iOS Shortcuts (`POST /api/capture`), `AuthGuard` enforces bearer-token authentication and strict CORS/origin validation on all non-loopback requests.

### 5. Frontend Stack & UI Surfaces (React + Vite + Bun + Aceternity UI CLI)

The frontend is built as a **React + Vite + TypeScript** single-page application served by the local **Bun** server (proxied via Vite in development, served statically in production), using **Tailwind CSS** and the **Aceternity UI CLI** (`components.json`, `motion`, `clsx`, `tailwind-merge`) so copied UI components live directly inside `src/web/components/ui/` under the user's own color tokens and visual identity (with Storybook omitted in v1).

*   **Component Boundary:** Aceternity UI components supply visual containers and dashboard surfaces, while dense financial tables, forms, and confirmation dialogs avoid blocking animation delays and respect `prefers-reduced-motion`. All UI components remain strictly presentational and read ViewModels from `QueryAndProjectionService` without duplicating domain math.

Four focused views consume `QueryAndProjectionService`:
1.  **Mission Control:** Safe-to-Spend Free Cash, dynamic daily runway, quarantined reserves, upcoming 30-day/next-month projection, same-day CC 15th alert, and leak indicators.
2.  **Cycle Obligations:** Current quincena checklist with one-click "Mark Paid + Drop Receipt" and variable-amount override.
3.  **Tabular Ledger & Reconciliation:** Excel-style filterable transaction grid and 17th credit card statement diff view.
4.  **Proposal & Capture Inbox:** Pending AI mutations and iPhone street-capture drafts showing exact before/after balance previews for one-click approve or reject.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Income + Expense Only Core Model (Without Transfers/Allocations)

*   **Pros:** Fewer transaction types and simpler single-entry table schema.
*   **Cons:** Treating `$40.00` savings deposits, `$30.00` credit card payments, and `$534.00` December carryover reserves as plain expenses inflates spending leak metrics and breaks account balance reconciliation.
*   **Reason for Rejection:** Rejected by author: internal balance movements and liability paydowns must be modeled as `Transfer` entries and virtual reservations so real discretionary spending and net cash flow stay accurate.

### Alternative B: Wrapping `@actual-app/api` or Adopting Actual Budget As-Is

*   **Pros:** Eliminates building base transaction CRUD, schedules, and CRDT reconciliation logic from scratch.
*   **Cons:** Verified `@actual-app/api` documentation shows Actual Budget exposes no HTTP/REST endpoints—its API runs Actual's headless JS engine over a downloaded budget file, lacks native receipt attachment endpoints in the public API, and models monthly envelopes rather than Panama semi-monthly (`Q15`/`Q30`) cycles. Adopting Actual's UI as-is also removes custom visual identity and Mission Control views.
*   **Reason for Rejection:** Rejected by author: wrapping `@actual-app/api` under a custom React UI would require maintaining a parallel database for receipts, card metadata, and AI proposals while fighting monthly envelope assumptions.

### Alternative C: Firefly III or hledger

*   **Pros:** Mature open-source ledgers with native attachments, transfers, and community MCP servers.
*   **Cons:** Built on PHP/Laravel or Haskell plain-text workflows rather than TypeScript; harder for the author to customize UI identity or encode Panama-specific semi-monthly and credit card rules directly.
*   **Reason for Rejection:** Rejected by author: author knows TypeScript and wants full ownership over both visual components and deterministic domain rules.

### Alternative D: Browser-Only Storage (`IndexedDB` / OPFS) or Cloud Sync (`Turso + R2`) from Day 1

*   **Pros:** `IndexedDB` requires zero backend process; cloud sync (`Turso + R2` under `saider.dev`) gives 24/7 mobile access even when the PC is off.
*   **Cons:** `IndexedDB` strands data inside one desktop browser profile, blocks local MCP/LLM file access, and risks Safari storage eviction of receipt images. Conversely, cloud replication on day 1 introduces public authentication, TLS, sync conflict handling, and hosting overhead before the core workflow is proven.
*   **Reason for Rejection:** Rejected by author: local Bun + SQLite (WAL) + disk `receipts/` avoids browser lock-in and cloud sync complexity while leaving a private-tunnel path open for iOS.

### Alternative E: HTTP-Only API or Embedded In-App LLM Chat (Instead of Dual MCP + HTTP)

*   **Pros:** HTTP-only keeps one transport protocol; an embedded chat panel keeps all AI interaction in one browser tab.
*   **Cons:** HTTP-only forces external glue scripts whenever connecting MCP-native desktop agents like Gemini CLI; an embedded chat UI locks the user into Agatha's chat client and couples the app to specific LLM provider SDKs and API keys.
*   **Reason for Rejection:** Rejected by author: exposing one shared `QueryAndProjectionService` over both local MCP and HTTP REST lets any external AI client plug in without owning business math.

### Alternative F: Unsupervised AI Writes or Exact Bank-Cent Interest Replication

*   **Pros:** Direct AI writes reduce one confirmation click; cloning exact bank interest formulas promises zero statement delta.
*   **Cons:** Smaller local LLMs can misclassify transfers, double-quarantine December payouts, or corrupt balances; local Panama banks vary in daily-average-balance rules, 360/365-day bases, and 7% ITBMS charges on fees.
*   **Reason for Rejection:** Rejected by author: all AI writes and mobile captures must pass through a human-approved `MutationProposal` queue, and credit card projections use deterministic `2%` monthly estimation paired with statement reconciliation on the 17th.

### Alternative G: Astro (`@astrojs/node` + React Islands) or Next.js App Router

*   **Pros:** Astro reduces static page JS and bundles API routes; Next.js matches Aceternity UI's `"use client"` and `next/image` defaults out of the box.
*   **Cons:** Verified Aceternity + Astro setups require stripping `"use client"`/`next/image` and isolating `motion/react` in `client:only="react"` islands to avoid SSR hydration errors, while Agatha's four interactive screens need shared client state. Next.js adds App Router caching and bundler complexity around native SQLite.
*   **Reason for Rejection:** Rejected by author: React + Vite SPA served by a single Bun server avoids SSR hydration friction, keeps shared client state direct, and pairs with `bun:sqlite` without native build tooling.

### Alternative H: PC-Only Manual Entry or Synced-Folder Capture Inbox (Instead of Private-Tunnel Endpoint)

*   **Pros:** PC-only entry has zero network surface; a synced folder avoids configuring a tunnel or bearer token.
*   **Cons:** PC-only entry risks forgetting small daily cash expenses in David before returning home; a synced folder depends on third-party drive sync latency and conflict files.
*   **Reason for Rejection:** Rejected by author: a single token-protected `POST /api/capture` endpoint behind a private tunnel (Tailscale/Cloudflare Access) feeds mobile street captures straight into the `MutationProposal` queue.

### Alternative I: Storybook Component Library Documentation in v1

*   **Pros:** Isolated visual documentation and component catalog from day one.
*   **Cons:** Delays shipping the core semi-monthly ledger, receipt checklist, and cash-flow dashboard by weeks.
*   **Reason for Rejection:** Deferred by author: visual design is built directly in the app with Aceternity UI (`src/web/components/ui/`); Storybook remains out of v1 scope.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Security & Privacy:** Server binds to `127.0.0.1` by default. `AuthGuard` enforces bearer-token validation on exposed tunnel routes (`POST /api/capture`). Cloud AI read profiles redact PII (`last4`, `bank`, `employer`) before leaving the machine.
*   **Performance & Token Budgets:** Pre-aggregated read endpoints and MCP tools cap response payloads at `<= 4,000` tokens so local LLMs (8k–32k context) and cloud quotas remain fast and bounded. Uploaded receipt images are re-encoded/downscaled to WebP on ingest.
*   **Backup & Rollback:** SQLite runs in WAL mode with ordered SQL migrations, startup `PRAGMA integrity_check`, missing-receipt verification against `data/receipts/`, and atomic `.backup` + receipt archive snapshots for full local rollback.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Target Files to Create/Modify

#### 1. `package.json`, `tsconfig.json`, `vite.config.ts`, `components.json`, `drizzle.config.ts`, `.env.example`, `README.md` (Create)

*   **Type / Scope:** Project Configuration & Documentation
*   **Proposed Changes:**
    *   `package.json`: Define Bun runtime scripts (`dev`, `build`, `start`, `mcp`, `test`, `typecheck`, `lint`, `backup`), runtime dependencies (`react`, `react-dom`, `hono`, `drizzle-orm`, `zod`, `@modelcontextprotocol/sdk`, `date-fns`, `@date-fns/tz`, `motion`, `clsx`, `tailwind-merge`, `lucide-react`, `sharp`), and dev dependencies (`vite`, `@vitejs/plugin-react`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `drizzle-kit`, `@types/react`, `@types/react-dom`, `@biomejs/biome` or `eslint`).
    *   `tsconfig.json`: Configure strict TypeScript (`strict: true`, `moduleResolution: "bundler"`) and `@/*` path aliases required by the Aceternity UI CLI.
    *   `vite.config.ts`: Configure React + Tailwind CSS v4 (`@tailwindcss/vite`) and proxy `/api/*` requests during development to the local Bun server (`127.0.0.1`).
    *   `components.json`: Configure Aceternity UI / shadcn CLI target paths (`src/web/components/ui`, `src/web/lib/utils.ts`, Tailwind CSS entry).
    *   `drizzle.config.ts`: Point Drizzle Kit to `./src/db/schema.ts` and `./drizzle` output directory for ordered SQLite migrations.
    *   `.env.example`: Document local configuration (`AGATHA_PORT`, `AGATHA_BIND_HOST=127.0.0.1`, `AGATHA_DATA_DIR=./data`, `AGATHA_BACKUP_DIR=./backups`, `AGATHA_CAPTURE_TOKEN`, `AGATHA_AI_REDACT_PII=true`).
    *   `README.md`: Document local setup on Bun, Aceternity UI CLI component additions, MCP client registration (Gemini CLI / local LLMs), private-tunnel setup for iOS Shortcuts (`POST /api/capture`), and SQLite + receipt backup/restore procedures.

#### 2. `src/core/money.ts` (Create)

*   **Type / Scope:** Pure Financial Core (Arithmetic)
*   **Proposed Changes:** Define a branded `Cents` integer type and deterministic math helpers (`addCents`, `subCents`, `multiplyBps`, `allocateEvenly`) with explicit `HALF_UP` rounding only at projection/display boundaries. Prevents IEEE-754 floating-point drift across recurring splits and interest projections.

#### 3. `src/core/calendar.ts` (Create)

*   **Type / Scope:** Pure Financial Core (Panama Semi-Monthly Calendar)
*   **Proposed Changes:** Implement `America/Panama` (`UTC-5`) civil-date helpers (`YYYY-MM-DD`), `PayCycleId` (`YYYY-MM-Q15`, `YYYY-MM-Q30`) parsing/iteration, February `min(30, lastDayOfMonth)` clamping, optional weekend/holiday deposit-date adjustment, and dynamic `remainingDaysInCycle` calculation.

#### 4. `src/core/ledger.ts` (Create)

*   **Type / Scope:** Pure Financial Core (Physical Ledger Invariants)
*   **Proposed Changes:** Compute account balances and validate append-only ledger entries (`Income`, `RealExpense`, `Transfer`, `ReconciliationAdjustment`). Enforces zero-sum legs on `Transfer` entries, distinguishes `occurredOn` vs. `postedOn` dates, and applies credit card purchase (`RealExpense` + liability increase) vs. payment (`Transfer` + liability reduction) invariants.

#### 5. `src/core/cycles.ts` (Create)

*   **Type / Scope:** Pure Financial Core (Obligations, Carryover Quarantine & Free Cash)
*   **Proposed Changes:** Materialize `CycleObligation` instances (`Upcoming`, `Due`, `PaidUnverified`, `PaidWithProof`, `Reconciled`) from effective-dated `RecurringTemplate` records (`validFrom`, `validTo`). Implement parameterized `CarryoverAllocation` (splitting consolidated payouts such as Dec 15 into Q15 funding, virtual Q30 `$534.00` reserve until Dec 30 rollover, and surplus) and compute read-only `AvailableChecking`, Safe-to-Spend Free Cash, and dynamic daily allowance.

#### 6. `src/core/credit-card.ts` (Create)

*   **Type / Scope:** Pure Financial Core (Card Cycle & Reconciliation)
*   **Proposed Changes:** Map transaction civil dates onto `18th–17th` statement windows due on the `15th` of the following month, emit a pre-15th same-day settlement cushion warning when Q15 payday matches the due date, project estimated interest at `2%` monthly (`200` bps), and calculate `StatementSnapshot` reconciliation deltas (`bankStatementCents - projectedCents`) for explicit adjustment entries.

#### 7. `src/core/leaks.ts` (Create)

*   **Type / Scope:** Pure Financial Core (Forecasting & Leak Signals)
*   **Proposed Changes:** Compute deterministic rolling cash-flow projections (current cycle, next 2 cycles, 12-month schedule including October `$32.00` debit fee and December quarantine) and emit structured leak signals: (a) discretionary spending exceeding cycle Free Cash, (b) positive statement reconciliation variance, (c) variable bill actuals exceeding baseline template, and (d) paid obligations missing receipt proof.

#### 8. `src/core/schemas.ts` (Create)

*   **Type / Scope:** Shared Validation & API Contracts
*   **Proposed Changes:** Define Zod schemas for accounts, transactions, recurring templates, statement snapshots, `MutationProposal` payloads, mobile `CapturePayload`, and bounded read-summary DTOs (`<= 4,000` tokens) shared identically across HTTP routes, MCP tools, and frontend requests.

#### 9. `src/db/schema.ts`, `src/db/client.ts`, `drizzle/0000_initial.sql`, `src/db/seed.ts` (Create)

*   **Type / Scope:** Persistence Layer (`bun:sqlite` + Drizzle ORM)
*   **Proposed Changes:**
    *   `src/db/schema.ts` & `drizzle/0000_initial.sql`: Define normalized tables (`accounts`, `transactions`, `recurring_templates`, `cycle_obligations`, `carryover_rules`, `receipt_assets`, `statement_snapshots`, `mutation_proposals`, `audit_events`) with integer-cent columns, foreign keys, and uniqueness constraint `(recurring_template_id, pay_cycle_id)` for idempotent bill tracking.
    *   `src/db/client.ts`: Open `bun:sqlite` in WAL mode with `PRAGMA foreign_keys = ON` and expose `runIntegrityCheck()`.
    *   `src/db/seed.ts`: Provide an idempotent baseline setup reading editable `data/seed.config.json` (seeding Checking/Debit with October `$32.00` fee & day-3 fraud insurance template, Savings `$20.00`, Credit Card `$912.32` at `2%`/mo due 15th/close 17th, Q15/Q30 recurring templates, and Dec 15 carryover rule) without overwriting existing user data.

#### 10. `src/storage/receipts.ts` & `src/storage/backup.ts` (Create)

*   **Type / Scope:** Local File Storage & Backup Utilities
*   **Proposed Changes:**
    *   `src/storage/receipts.ts`: Validate uploaded MIME types (JPEG, PNG, WebP, HEIC, PDF), downscale/convert images to WebP via `sharp`, compute SHA-256, store atomically under `data/receipts/<sha256>.<ext>`, and verify disk presence on startup.
    *   `src/storage/backup.ts`: Execute atomic SQLite `.backup` snapshots paired with `data/receipts/` archiving to `AGATHA_BACKUP_DIR`, returning backup age and verification status for dashboard health indicators.

#### 11. `src/services/ledger-service.ts`, `src/services/query-projection-service.ts`, `src/services/proposal-service.ts` (Create)

*   **Type / Scope:** Application Services & AI Gateway
*   **Proposed Changes:**
    *   `src/services/ledger-service.ts`: Execute transactional writes for manual UI forms and confirmed proposals, verify post-write balance/transfer invariants inside the same SQLite transaction, link `receipt_assets`, and write `audit_events` (`traceId`, `actor`, `beforeBalances`, `afterBalances`).
    *   `src/services/query-projection-service.ts`: Single read/projection facade combining SQLite state with `src/core/` pure functions to serve dashboard ViewModels and bounded AI summaries (`getCycleSummary`, `getProjection`, `getLeakReport`, `queryTransactions`), redacting PII (`last4`, `bank`, `employer`) when `redactPii: true`.
    *   `src/services/proposal-service.ts`: Stage AI and mobile captures in `mutation_proposals` (`pending | approved | rejected`), enforce `idempotencyKey` deduplication and `baseLedgerRevision` staleness checks, compute before/after balance previews, and route human approval through `LedgerService`.

#### 12. `src/server/auth-guard.ts`, `src/server/routes.ts`, `src/server/index.ts`, `src/mcp/server.ts` (Create)

*   **Type / Scope:** Bun HTTP Server, Security Boundary & Local MCP Server
*   **Proposed Changes:**
    *   `src/server/auth-guard.ts`: Enforce loopback-only defaults and require valid bearer token (`AGATHA_CAPTURE_TOKEN`) + origin checks on non-loopback or tunnel requests.
    *   `src/server/routes.ts` & `src/server/index.ts`: Expose Hono REST routes (`/api/dashboard`, `/api/cycles/:id`, `/api/obligations/:id/pay`, `/api/transactions`, `/api/receipts`, `/api/reconcile`, `/api/proposals`, `/api/capture`, `/api/ai/read/*`, `/api/health`) and serve the static Vite SPA in production alongside startup SQLite/receipt integrity checks.
    *   `src/mcp/server.ts`: Expose standalone Bun stdio MCP server registering bounded read tools and `propose_mutation` backed by the same `QueryAndProjectionService` and `ProposalService`.

#### 13. `index.html`, `src/web/index.css`, `src/web/lib/utils.ts`, `src/web/lib/api.ts`, `src/web/components/ui/*`, `src/web/pages/*.tsx`, `src/web/App.tsx`, `src/web/main.tsx` (Create)

*   **Type / Scope:** Frontend SPA (React + Vite + Tailwind + Aceternity UI)
*   **Proposed Changes:**
    *   `index.html`, `src/web/index.css`, `src/web/lib/utils.ts`: Bootstrap Vite SPA, Tailwind CSS v4 custom design tokens, `prefers-reduced-motion` rules, and Aceternity UI `cn()` helper.
    *   `src/web/components/ui/*`: Aceternity UI CLI-installed components customized with user-owned colors and restrained animation defaults.
    *   `src/web/lib/api.ts` & `src/web/App.tsx`: Typed API client and navigation shell coordinating shared state refresh across views after payments, reconciliations, or proposal approvals.
    *   `src/web/pages/MissionControl.tsx`: Render Safe-to-Spend Free Cash, dynamic daily runway, Dec 15 quarantine status, 30-day/12-month projections, CC 15th collision alert, and leak signals.
    *   `src/web/pages/CycleObligations.tsx`: Render current quincena bill checklist with 1-click "Mark Paid + Drop Receipt" upload and variable amount override.
    *   `src/web/pages/TabularLedger.tsx`: Render Excel-style filterable ledger table (`Income`, `RealExpense`, `Transfer`, `ReconciliationAdjustment`), manual transaction modal, and 17th CC statement reconciliation diff workflow.
    *   `src/web/pages/ProposalInbox.tsx`: Render staged AI proposals and iPhone street-capture entries with before/after balance diffs and Approve/Reject actions.

#### 14. `tests/core/*.test.ts`, `tests/services/*.test.ts`, `tests/server/*.test.ts` (Create)

*   **Type / Scope:** Automated Verification Suite (`bun test`)
*   **Proposed Changes:**
    *   `tests/core/money-calendar.test.ts`: Verify integer-cent rounding, Feb 28/29 Q30 clamping, `America/Panama` evening civil dates, and dynamic daily allowance.
    *   `tests/core/cycles-december.test.ts`: Verify Q15 (`$430.34` -> `$103.66`) and Q30 (`$388.49` -> `$145.51`) math, Dec 15 consolidated payout quarantine (`$534.00` hold + Décimo surplus), and carryover idempotency.
    *   `tests/core/credit-card.test.ts`: Verify `18th–17th` -> `15th` statement mapping, `RealExpense` vs. `Transfer` separation, `2%` monthly projection, and statement reconciliation delta entries.
    *   `tests/services/proposals-audit.test.ts`: Test `MutationProposal` staleness rejection, idempotency deduplication, before/after diff previews, `audit_events`, and cloud PII redaction against an isolated SQLite DB.
    *   `tests/server/api-capture-receipts.test.ts`: Test `AuthGuard` blocking unauthenticated non-loopback calls, `POST /api/capture`, multipart receipt upload + SHA-256 disk persistence, and startup missing-receipt detection.

### Verification Plan

*   **Compilation / Build:** `bun run build` (runs Vite production SPA build + Bun TypeScript bundle/check).
*   **Unit & Integration Tests:** `bun test` (runs all `tests/core/`, `tests/services/`, and `tests/server/` suites against isolated temporary SQLite databases and receipt directories).
*   **Static Analysis & Linting:** `bunx tsc --noEmit` and `bun run lint` (Biome/ESLint check across `src/` and `tests/`).
*   **Test Coverage Requirement:** `>= 90%` branch/line coverage on `src/core/` (accounting math, calendar clamping, Dec 15 quarantine, and credit card cycle rules) via `bun test --coverage`.
*   **E2E / Integration:** Automated round-trip tests invoking MCP tools (`get_cycle_summary`, `propose_mutation`) and HTTP routes (`POST /api/capture`, `POST /api/obligations/:id/pay`, `POST /api/proposals/:id/approve`) against a clean seeded SQLite file, verifying zero invariant drift and clean `PRAGMA integrity_check`.

--------------------------------------------------------------------------------

*Drafted with EGM*