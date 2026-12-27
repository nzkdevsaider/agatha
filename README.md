<div align="center">

<img src="public/icon.svg" alt="Agatha" width="128" height="128" />

# Agatha

**Local-first money management.**

Your money stays on your machine. One SQLite file. AI proposes, you approve.

[![Bun](https://img.shields.io/badge/bun-%3E%3D1.4-000000?style=flat-square&logo=bun&logoColor=white)](https://bun.sh)
[![TypeScript](https://img.shields.io/badge/typescript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![SQLite](https://img.shields.io/badge/sqlite-local--first-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)
[![MCP](https://img.shields.io/badge/MCP-server-7C3AED?style=flat-square)](https://modelcontextprotocol.io)

[Getting started](#getting-started) · [Features](#features) · [AI and MCP](#ai-and-mcp) · [Architecture](#architecture) · [Security](#security)

</div>

## Summary

Agatha is a finance web app. It answers one question: how much can you still spend before the next payday? It runs on your own machine:

- **Local data.** Everything lives in one SQLite file (`bun:sqlite` in WAL mode). No account and no cloud service is required.
- **Honest numbers.** Free cash is computed from the ledger and your unpaid obligations, never stored, and the dashboard shows the formula behind each figure.
- **Append-only ledger.** Entries are never edited, and every operation is sealed in a hash chain.
- **AI with a human in the loop.** AI clients read bounded summaries and submit proposals. Nothing moves until you approve it.
- **Bring your own model.** The in-app chat works with Ollama, Gemini or a custom endpoint.

## How it works

```mermaid
flowchart LR
  UI[React web app] -->|HTTP /api| API[Hono server on Bun]
  Shortcut[Phone capture] -->|Bearer token| API
  Client[AI client] -->|stdio| MCP[MCP server]
  API --> Services
  MCP --> Services
  Services --> Core[Pure money logic]
  Services --> DB[(SQLite)]
  Services --> Files[Receipts and backups]
```

1. The web app, a phone shortcut or an AI client sends a request. The API and the MCP server share the same services.
2. Money rules run in `src/core/`, which has no I/O, database or React imports. Amounts are integer cents and dates are civil dates in the device time zone.
3. Each ledger operation is written and sealed in the `ledger_commits` hash chain.
4. Figures such as free cash and the daily allowance are computed on read.
5. A scheduler in the server checks every minute for notifications that are due and delivers them in the app or to a webhook.
6. The server watches the database for changes, from the MCP server too, and tells every open tab to refresh over `GET /api/events`.

## Features

| Area          | What it does                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------- |
| Dashboard     | Free cash, daily allowance, balances, leaks and forecast. The layout can be changed by the AI. |
| Obligations   | Recurring payments per pay cycle, with grace days, receipts, cards and subscriptions.          |
| Movements     | Income, expenses and transfers, with filters and OFX import.                                   |
| Accounts      | Accounts, banks and credit cards.                                                              |
| Categories    | Create, rename and recategorize.                                                               |
| Audit log     | What was done, by whom, and whether it succeeded.                                              |
| Notifications | In-app notification center and an optional signed webhook.                                     |
| Settings      | Theme, private mode that masks amounts, backups and a full data wipe.                          |

The interface is available in English and Spanish.

## Getting started

You need **[Bun](https://bun.sh)**. The AI chat also needs a model provider.

```sh
bun install
cp .env.example .env    # set AGATHA_CAPTURE_TOKEN, e.g. `openssl rand -hex 32`
bun run dev             # API on http://127.0.0.1:3001, UI on http://127.0.0.1:5173
```

A new installation starts empty and opens the onboarding.

### Production

```sh
bun run build
bun run start           # API and UI on http://127.0.0.1:3001
```

### Configuration

| Variable                           | Default                     | Purpose                                                  |
| ---------------------------------- | --------------------------- | -------------------------------------------------------- |
| `AGATHA_PORT`                      | `3001`                      | Server port.                                             |
| `AGATHA_BIND_HOST`                 | `127.0.0.1`                 | Server address.                                          |
| `AGATHA_DATA_DIR`                  | `./data`                    | Database, receipts and optional `seed.config.json`.      |
| `AGATHA_BACKUP_DIR`                | `./backups`                 | Backup destination.                                      |
| `AGATHA_AUTO_BACKUP_INTERVAL_MS`   | `300000`                    | Automatic backup interval.                               |
| `AGATHA_CAPTURE_TOKEN`             | none                        | Bearer token for capture and remote requests.            |
| `AGATHA_AI_BASE_URL`               | Ollama on `127.0.0.1:11434` | Model endpoint.                                          |
| `AGATHA_AI_MODEL`                  | `qwen2.5:7b`                | Model name.                                              |
| `AGATHA_AI_API_KEY`                | empty                       | Key for the model provider.                              |
| `AGATHA_AI_REDACT_PII`             | `true`                      | Redact personal data from what the AI reads.             |
| `AGATHA_WEBHOOK_SECRET`            | none                        | Signs webhook notifications.                             |

### Phone capture

`POST /api/capture` records an expense from your phone, for example with an iOS Shortcut.

1. Expose `127.0.0.1:3001` privately, with Tailscale Serve or a Cloudflare Tunnel with Access.
2. Set a strong `AGATHA_CAPTURE_TOKEN`.
3. Send the request with `Authorization: Bearer <AGATHA_CAPTURE_TOKEN>`. Receipts must be JPEG, PNG, WebP or PDF, up to 10 MB, so convert HEIC photos to JPEG first.

### Desktop app

Agatha also ships as a desktop app built with Tauri, for Windows, macOS and Linux. It runs its own server on `127.0.0.1:47821` and starts with an empty database. You need [Rust](https://rustup.rs) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
bun run desktop        # development window, uses ./data like bun run dev
bun run desktop:build  # installer, needs TAURI_SIGNING_PRIVATE_KEY
```

The app keeps its data apart from `./data`:

| System  | Data folder                                                 |
| ------- | ----------------------------------------------------------- |
| Windows | `%APPDATA%\dev.nzkdevsaider.agatha`                        |
| macOS   | `~/Library/Application Support/dev.nzkdevsaider.agatha`     |
| Linux   | `~/.local/share/dev.nzkdevsaider.agatha`                    |

To use the MCP server on that data, set `AGATHA_DATA_DIR` to its `data` folder and `AGATHA_BACKUP_DIR` to its `backups` folder.

### Releases

Work flows from `feat/*` to `development` to `main`. To release, set `version` in `package.json`, merge into `main`, then tag it:

```bash
git tag v0.1.0
git push origin v0.1.0
```

The `release` workflow checks the tag, runs the tests, builds every installer and publishes the release. Installed apps look for a new version on start and every six hours. The builds are not signed with Apple or Windows certificates, so the system warns about an unknown publisher.

## AI and MCP

Register the stdio MCP server in your AI client, with `cwd` set to your copy of the repository:

```json
{
  "mcpServers": {
    "agatha": {
      "command": "bun",
      "args": ["run", "src/mcp/server.ts"],
      "cwd": "/path/to/agatha"
    }
  }
}
```

It exposes tools to read the cycle summary, projections, leaks, obligations, movements and accounts, to arrange the dashboard, and to work with categories. Changes to money and accounts are staged as proposals for your approval.

## Architecture

| Path            | Role                                                       |
| --------------- | ---------------------------------------------------------- |
| `src/core/`     | Pure money, calendar and dashboard logic.                  |
| `src/db/`       | Drizzle schema, client and seed.                           |
| `src/services/` | Use cases over the database.                               |
| `src/storage/`  | Receipts and backups.                                      |
| `src/modules/`  | Per-domain AI tools, settings and notification plans.      |
| `src/server/`   | Hono API, auth guard and static serving.                   |
| `src/mcp/`      | Stdio MCP server.                                          |
| `src/web/`      | React 19, Vite, Tailwind CSS v4 and shadcn/ui on Base UI.  |
| `drizzle/`      | SQL migration.                                             |

## Security

- The server listens on `127.0.0.1` by default.
- Capture requests, and requests that arrive through a proxy or tunnel, need the Bearer token.
- AI clients never change balances directly.
- Wiping the database is not available to the AI.

## Development

```sh
bun test
bun run typecheck
bun run lint
bun run storybook       # components and brand docs on http://localhost:6006
bun run backup          # SQLite VACUUM INTO plus a receipts snapshot
```

AI coding agents should start at [AGENTS.md](./AGENTS.md). Screen design rules are in [DESIGN.md](./DESIGN.md) and review rules in [REVIEW.md](./REVIEW.md).
