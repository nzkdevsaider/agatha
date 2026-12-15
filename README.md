# Agatha — Personal Finance Mission Control System

Local-first TypeScript personal finance system built for Panama semi-monthly (`Q15`/`Q30`) cash-flow management using **Bun**, **SQLite (`bun:sqlite` WAL)**, **Drizzle ORM**, **Hono**, **React + Vite + Tailwind v4**, **Aceternity UI CLI**, and **MCP**.

## Quick Start

```bash
bun install
cp .env.example .env
cp data/seed.config.example.json data/seed.config.json
# Edit data/seed.config.json to set your debitFraudInsuranceCents and opening balances
bun run seed
```

### Development

Run the Bun API server and Vite dev server in two terminals:

```bash
bun run dev:server   # http://127.0.0.1:3001
bun run dev:web      # http://127.0.0.1:5173 (proxies /api -> 3001)
```

### Production Build & Single-Server Start

```bash
bun run build
bun run start        # Serves both /api/* and dist/web SPA on http://127.0.0.1:3001
```

## Adding Aceternity UI Components

`components.json` is configured for Tailwind v4 (`src/web/index.css`) and `@aceternity`:

```bash
npx shadcn@latest add @aceternity/<component-name>
```

## Connecting AI Clients (Local MCP Server)

Register the standalone stdio MCP server in Gemini CLI, Antigravity, or a local LLM host:

```json
{
  "mcpServers": {
    "agatha": {
      "command": "bun",
      "args": ["run", "src/mcp/server.ts"],
      "cwd": "C:/Users/sebas/Documents/Proyectos/personal/agatha"
    }
  }
}
```

Exposed tools: `get_cycle_summary`, `get_projection`, `get_leak_report`, `query_transactions`, and `propose_mutation` (all writes stage into `mutation_proposals` for human approval).

## Mobile Street Capture (iOS Shortcut via Private Tunnel)

1. Expose `127.0.0.1:3001` privately via Tailscale Serve or Cloudflare Tunnel + Access.
2. Set a strong `AGATHA_CAPTURE_TOKEN` in `.env`.
3. In your iOS Shortcut, add **Convert Image to JPEG** before uploading receipts (Windows `sharp` prebuilt binaries exclude HEIC), then `POST /api/capture` with `Authorization: Bearer <AGATHA_CAPTURE_TOKEN>`.

## Backups & Verification

```bash
bun run backup          # Atomic SQLite VACUUM INTO + receipts snapshot
bun run typecheck       # tsc --noEmit
bun run lint            # biome check src tests
bun test --coverage     # Unit, service, server, and E2E tests
```
