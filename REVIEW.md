# Review instructions

Failure in this repo means a wrong balance, lost or rewritten ledger history, or financial data reachable from outside the machine. That is always Important.

- A claim about behavior needs a file and a line as evidence.
- If a bug is part of a pattern, say so, so every case gets fixed.
- Money is integer cents and dates are `America/Panama` civil dates; flag any float amount or UTC date math.
- Ledger entries are append-only and a `Transfer` is two zero-sum legs; flag any update or delete of a ledger row.
- When `src/server/auth-guard.ts` or `POST /api/capture` changes, check that proxy and tunnel headers still require the Bearer token.
- AI and chat code must stage proposals, never write balances, categories, accounts or banks directly.
- Skip `bun.lock`, `drizzle/` snapshots, `storybook-static/` and anything `scripts/check.sh` already checks.
- Style and naming are a Nit. Report five of those at most.
