# Agatha — Personal Finance Mission Control System

* **Author:** Sebastián Morales
* **Date:** 2026-12-09

## Overview

Agatha is a local-first TypeScript personal finance application designed for a single user in David, Chiriquí, Panama (USD/PAB 1:1 parity, semi-monthly payroll on the 15th and 30th). It replaces ad-hoc Gemini chat tracking with a persistent, deterministic financial engine, receipt-backed bill tracking, a visual dashboard for cash-flow projections and spending leak detection, and a read-free / supervised-write interface compatible with interchangeable AI models (Gemini and local LLMs).

## Analysis

All seven Goldfish brainstorm lenses (`egm-design`, `egm-codebase-details`, `egm-zoom-out`, `egm-comprehension`, `egm-implementation-readiness`, `egm-structural`, `egm-inventive-catalyst`) reviewed the anchored hypothesis in parallel. Below is the deduplicated synthesis of risks, structural contradictions, catalog patterns, and trade-offs.

### Reviewer Status

| Reviewer | Status |
| --- | --- |
| `egm-design` | completed |
| `egm-codebase-details` | completed |
| `egm-zoom-out` | completed |
| `egm-comprehension` | completed |
| `egm-implementation-readiness` | completed |
| `egm-structural` | completed |
| `egm-inventive-catalyst` | completed |

### 1. Build vs. Buy & Scope Size (Resolved: Lean Custom TypeScript Core)

* **Finding (Blocker/Major):** Building a full custom ledger, recurring engine, receipt store, reconciliation UI, and custom dashboard from scratch represents several weeks of engineering for roughly 15–25 monthly transactions (~$1,068/month baseline).
* **API Verification & Decision:** Official `@actual-app/api` docs confirm Actual Budget does not expose HTTP/REST endpoints—it runs Actual's headless JS engine locally over a downloaded CRDT file, lacks native attachment management in the public API, and assumes monthly envelope budgeting rather than Panama semi-monthly cycles. Wrapping it under a custom UI would require maintaining a second parallel database for receipts, card metadata, and AI proposals. The author selected **Camino 2 (Lean Custom TypeScript + SQLite Core)**—cutting speculative v1 complexity by keeping a pure TypeScript domain core, 4–5 SQLite tables, local disk receipts, a local MCP/API boundary, and an Excel-style tabular + checklist UI before expanding into richer charts.

### 2. Persistence, Receipt Storage & PC-to-iOS Transition

* **Finding (Blocker):** "Local-first web app on PC first, iOS via `saider.dev` later" leaves persistence ambiguous. Browser-only storage (IndexedDB/OPFS) creates a single-device silo that cannot be shared with iOS Safari without building a sync/CRDT engine, and Safari storage eviction risks silently deleting receipt images. Conversely, exposing an unauthenticated local server over a tunnel later creates security exposure.
* **Catalog Pattern:** Run a thin local Node/Bun TypeScript server backed by SQLite (WAL mode, ordered SQL migrations) and store receipts on disk using content-addressed or relative storage keys (`receipts/<sha256>.webp|pdf`, storing `mimeType`, `sha256`, and `byteSize` in SQLite). Keep an `AuthGuard` middleware boundary in place from v1 (bypassable only when bound strictly to `127.0.0.1`), and automate SQLite + receipt snapshot backups.

### 3. Deterministic Accounting Core, Integer Cents & Two-Layer Separation

* **Finding (Blocker):** Three structural risks exist in the financial model:
  1. **Float Drift:** Standard JavaScript `number` floats introduce penny rounding drift across recurring splits (`$430.34`, `$28.88`, `$13.96`) and interest projections.
  2. **Physical vs. Virtual Conflation:** Mixing physical account balances (Checking, Savings, Credit Card) with virtual buckets (Dec 15 `$534` quarantine, Free Cash) causes double-counting and breaks statement reconciliation.
  3. **Credit Card Recognition Ambiguity:** Treating `$40` savings transfers and `$30` credit card payments as outflows in Q15/Q30 free cash while also classifying Credit Card charges as Real Expenses risks counting card spending twice.
* **Catalog Pattern:**
  * Represent all monetary amounts as integer cents (`amountCents`) inside a pure, framework-agnostic `core/` TypeScript package.
  * Enforce a strict two-layer separation:
    1. **Physical Ledger Layer:** Append-only entries (`Income`, `RealExpense`, `Transfer`, `ReconciliationAdjustment`) reconciled against real accounts. Credit card purchases record a `RealExpense` and increase the Credit Card liability on transaction date; paying the card (`$30`) and funding Savings (`$40`) are `Transfer` entries.
    2. **Virtual Reservation Layer:** Free Cash and the Dec 15 `$534` Q30 quarantine are read-only, deterministic projections computed over physical balances (`availableChecking = checkingBalance - quarantinedReserves - unpaidCycleCommitments`), never fake ledger mutations.

### 4. Panama Semi-Monthly Calendar, Dec 15 Rule & Credit Card Date Collisions

* **Finding (Blocker/Major):** Several domain and calendar rules are currently underspecified or brittle if hardcoded:
  * **Semi-Monthly vs. Biweekly:** Paydays on the 15th and 30th are semi-monthly (24 cycles/year), not 14-day biweekly (26 cycles/year). February has 28/29 days (no 30th), 31-day months have 16 days in the second half (making fixed `/ 15` daily cash rates inaccurate), and weekends/Panamanian holidays shift deposit dates. Storing UTC timestamps without explicit `America/Panama` (UTC-5) civil dates causes evening purchases after 19:00 local time to roll into the next UTC day.
  * **Hardcoded Rules:** Hardcoding `$534`, `$310`, or `if (month === 12)` breaks historical projections whenever salary, rent, or bills change.
  * **Credit Card Billing Overlap:** With a due date on the **15th** and statement closing date on the **17th**, the 15th payment settles the *previous* month's statement (closed on the prior 17th), and paying on the exact Q15 payday leaves zero ACH/settlement buffer. Furthermore, Panama credit card interest depends on bank-specific rules (average daily balance vs. residual balance, 360/365 day base, 7% ITBMS on fees/insurance).
  * **Cards & Fees:**
  * Debit Card: `$32.00` annual membership charged in **October**; monthly fraud insurance charged on the **3rd** of each month (stored as a configurable recurring template with dollar amount supplied during initial setup).
  * Credit Card (`$912.32` baseline debt): Payment due date on the **15th**, statement closing date on the **17th** (`18th–17th` cycle due `15th` of the following month); `RealExpense` recorded at purchase date and `$30/quincena` payments recorded as `Transfer`s. Interest rate confirmed at **2% monthly** (~24% APR), used for deterministic estimation alongside statement reconciliation on the 17th.
* **Catalog Pattern:**
  * Store civil dates (`YYYY-MM-DD` in `America/Panama`) and explicit `payCycleId` (`YYYY-MM-Q15` / `YYYY-MM-Q30`), clamping Q30 to `min(30, lastDayOfMonth)`. Calculate daily free cash dynamically as `remainingFreeCashCents / remainingDaysInCycle`.
  * Use **Effective-Dated Templates** (`validFrom`, `validTo`) that materialize per-cycle **Cycle Obligations** (`Upcoming` -> `Due` -> `PaidUnverified` -> `PaidWithProof` -> `Reconciled`).
  * Model Dec 15 quarantine as an idempotent, parameterized carryover allocation rule (assigning Q15 net to Q15 bills, locking expected Q30 net until cycle rollover on Dec 30, and classifying remaining deposit as surplus).
  * Model Credit Card cycles explicitly (`18th–17th` statement window -> due `15th` of following month) with a same-day settlement cushion warning, a simple configurable interest projection formula, and a first-class **Statement Snapshot & Reconciliation Adjustment** workflow on the 17th to capture bank interest/ITBMS/fee variance.

### 5. Interchangeable AI Boundary, Prompt Safety & Token Economics

* **Finding (Blocker/Major):** "Read-free / supervised-write" for interchangeable models (Gemini and local LLMs) lacks a transport protocol, approval UX, and context cap:
  * Sending raw transaction histories or uncompressed receipt images to LLMs scales linearly with time, blowing local LLM context windows (8k–32k tokens) and cloud quotas, while leaking card last-4 digits and employer PII to external APIs.
  * Parsing untrusted receipt OCR text or bank messages introduces prompt-injection risk if the AI can propose silent edits.
* **Catalog Pattern (CQRS AI Gateway):**
  * Expose one shared `QueryAndProjectionService` (via a local MCP server and/or OpenAI-compatible tool schema) returning bounded, pre-computed summaries (`getCycleSummary`, `getLeakReport`, `getProjection`, `queryTransactions` capped at <= 4k tokens per call), with optional PII redaction for cloud models.
  * Route all AI writes through a `MutationProposal` staging queue (`pending | approved | rejected`, Zod-validated, idempotency key, staleness check, and exact before/after balance diff preview). Human confirmation runs the same deterministic domain command used by manual UI forms and logs an immutable audit event.

### 6. Core Contradictions & Ideal Final Result (Inventive Catalyst)

| Contradiction | Inventive Transform | Trade-off |
| --- | --- | --- |
| **PC-first local DB vs. real-time street spending capture in David** (deferring mobile risks falling back to Gemini chat on the street) | **Capture Inbox (Intermediary + Segmentation):** Separate an append-only mobile capture inbox (synced note/photo queue or minimal private endpoint) from the canonical PC ledger | Adds a pending/unposted review step before items hit posted balances |
| **Zero-friction entry vs. receipt-backed auditability without bank APIs** | **Pre-Generated Cycle Drafts (Preliminary Action):** Pre-populate upcoming Q15/Q30 obligations and card fees ahead of payday so paying a bill is a 1-click "Mark Paid + Drop Receipt" action | Pre-built drafts need date/amount override when utilities vary (e.g., electricity) |
| **Custom user-owned visual UI (no Storybook) vs. calculation stability** | **Headless Domain Core (Extraction):** Isolate all math, invariants, and ViewModel projections in a pure TypeScript `core/` package with zero UI dependencies | Requires explicit typed contracts between `core/` and UI views |

* **Ideal Final Result (IFR):** Fixed bills, annual card fees, and seasonal quarantines pre-stage themselves per semi-monthly cycle; proving a bill is paid takes dropping a receipt onto a pre-built row; street expenses buffer into a low-friction capture queue; any LLM reads pre-computed summaries and proposes validated diffs without ever owning the math; and the user redesigns the UI freely without risking a single cent of drift.

### 7. Explicit "Leak Detection" & Mission Control Clarity

* **Finding (Major):** "Leak detection" and "Cash-flow forecast" have no shared formulas yet, which blocks implementation and UI design.
* **Recommendation:** Anchor both to deterministic rules computed in `core/`:
  * **Forecast Horizon:** Current quincena, next 2 quincenas, and 12-month rolling schedule (to make annual fees and December visible).
  * **Leak Detection Signals:** (a) discretionary spending exceeding remaining cycle Free Cash, (b) positive statement reconciliation variance (unexplained interest, ITBMS, or fee increases), (c) recurring bill amount creep vs. template baseline, and (d) paid obligations missing receipt proof.

## Goals vs. Non-Goals

* **In-Scope Goals (v1 Target):**
  * Pure, unit-tested TypeScript financial core (`amountCents`, `America/Panama` civil dates, `Income` / `RealExpense` / `Transfer` / `ReconciliationAdjustment` separation).
  * Semi-monthly cycle engine (`Q15` / `Q30` with Feb end-of-month clamping) + effective-dated recurring obligations + parameterized advance-payroll quarantine rule (supporting Dec 15 vacation + Décimo surplus).
  * Account and card tracking: Checking/Debit (provider, bank, last 4, annual membership, monthly fraud insurance), Savings (reserves + quarantined funds), Credit Card (provider, bank, last 4, 15th due date, 17th closing date, deterministic interest estimate, statement reconciliation).
  * Bill payment checklist with local receipt file attachment (`sha256` metadata) and explicit payment verification states.
  * "Mission Control" dashboard + Excel-style tabular ledger showing Free Cash runway, upcoming cycle projections, and deterministic leak signals, with visual identity owned by the user.
  * Read-only bounded query tools + staged `MutationProposal` approval queue for interchangeable AI clients (Gemini and local LLMs).
* **Out-of-Scope Non-Goals (Deferred / Excluded):**
  * Storybook component library documentation (deferred out of v1; user designs UI directly).
  * Official automatic Panama bank API sync or screen-scraping (manual/assisted entry + receipts in v1; import interface left extensible).
  * Multi-user accounts, multi-currency conversion (USD/PAB only), and public multi-tenant hosting on `saider.dev` in v1 (deferred until local core + `AuthGuard` boundary are ready).
  * Exact bank-cent interest replication without statement reconciliation.

## Alternatives Weighed

* **Income + Expense only core model (without Transfers/Allocations):** Rejected by author during brainstorm because `$40` savings deposits, `$30` credit card payments, and `$534` December quarantine allocations are internal balance movements or liability paydowns; recording them as expenses distorts spending leaks and balances.
* **Unsupervised AI ledger writes:** Rejected by author because interchangeable smaller local LLMs could misclassify transactions, violate quarantine rules, or introduce arithmetic errors.
* **Storybook + custom component library in v1:** Deferred by author because building and documenting a full design system before shipping the financial workflow risks weeks of delay before replacing Gemini chat.
* **Public cloud deployment on `saider.dev` from day 1:** Deferred by author because upfront public authentication, TLS, and remote binary storage add complexity and block straightforward local LLM integration before the core workflow is proven.
* **Exact bank-cent interest calculation without statement adjustment:** Rejected after technical critique because Panama banks apply varying average-daily-balance, 360/365-day, and 7% ITBMS rules; deterministic projection plus monthly statement reconciliation is required.
* **Adopting Actual Budget as-is or wrapping `@actual-app/api`:** Rejected by author after verifying `actualbudget.org/docs/api/` (Camino 2 chosen). Wrapping `@actual-app/api` forces a headless CRDT sync runtime, lacks native attachment support in the public API, and fights Panama semi-monthly (`Q15`/`Q30`) cycles; adopting Actual's UI as-is removes custom visual identity and bespoke Mission Control projections.
* **Firefly III / hledger:** Not chosen by author, who knows TypeScript and wants full control over visual design, custom Panama cycle rules, and a self-owned codebase.

## Key Decisions & Staging for Next Steps

### Resolved During Brainstorm
1. **Lean custom TypeScript + SQLite architecture (Camino 2):** Pure TypeScript `core/` package + local Node/Bun server with SQLite (WAL mode) + disk `receipts/` storage + minimal tabular/checklist UI first, rather than wrapping `@actual-app/api` or building heavy dashboards upfront.
2. **Three-part transaction core (`Income`, `RealExpense`, `Transfer`) + `ReconciliationAdjustment`** computed in integer cents (`amountCents`), separate from read-only virtual reservations (Free Cash, Dec 15 quarantine). Credit card purchases hit `RealExpense` on transaction date; `$30` card payments and `$40` savings allocations are `Transfer`s.
3. **Calendar & Card Schedules:** Q30 clamps to `min(30, lastDayOfMonth)` in `America/Panama` (UTC-5); daily free cash divides by actual `remainingDaysInCycle`; Debit `$32/yr` membership hits in October; Debit fraud insurance hits on the 3rd of each month (amount configurable at setup); CC cycle runs `18th–17th` due `15th` of next month at **2% monthly** estimated interest with statement reconciliation.
4. **Human-supervised AI boundary:** Shared `QueryAndProjectionService` exposed via local MCP/HTTP returning bounded pre-computed summaries (`<= 4k` tokens) and accepting schema-validated `MutationProposal` records requiring explicit human confirmation.
5. **User owns visual identity without Storybook in v1**, decoupled cleanly from the TypeScript financial core.

### Staging Decisions for `/egm-draft`
1. **Persistence & Tunnel Auth Seam:** Define SQLite WAL schema, ordered migrations, automated snapshot backup, and `AuthGuard` middleware ready before future iOS/`saider.dev` access.
2. **Configurable Setup Parameters:** Seed the Debit fraud insurance amount (day 3) and baseline Checking balance cleanly via an idempotent onboarding/config step rather than hardcoding constants.
3. **Street Capture Scope (PC-first vs. Capture Inbox):** Confirm in `/egm-draft` whether v1 keeps manual entry purely on PC or includes a minimal staged capture inbox for mobile expenses.
