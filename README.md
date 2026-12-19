# Stock Journal

Personal stock trading journal: Hono API + Svelte 5 SPA on one Cloudflare Worker (free plan).
Source of truth for the spec is the Notion "Stock Journal" project page.

## Prerequisites

- Node 22+ and npm
- Docker (local Postgres, from P0.3)
- A Cloudflare account (from P0.2)

## Setup

```sh
npm install
cp .dev.vars.example .dev.vars
npm run build   # the Worker serves ./dist, so build once before `dev`
npm run dev     # http://localhost:8787
```

`GET /api/v1/health` returns `{ "ok": true, "version": "dev" }`.

## Layout

`src/server` (Hono; `domain/` is pure logic), `src/shared` (Zod schemas), `src/web` (Svelte SPA),
`migrations`, `tests/{unit,api,e2e}`.

## Scripts

| Script                      | What it does                                              |
| --------------------------- | --------------------------------------------------------- |
| `dev`                       | `vite build --watch` + `wrangler dev` on port 8787        |
| `build`                     | Vite build to `dist/`, then `tsc` and `svelte-check`      |
| `lint` / `format`           | ESLint + Prettier check / write                           |
| `test`                      | Vitest unit tests                                         |
| `test:api`, `test:e2e`      | Placeholders until P0.4                                   |
| `db:generate`, `db:migrate` | Placeholders until P0.3                                   |
| `deploy`                    | Build, then `wrangler deploy` with the git sha as version |

## Cloudflare resources (P0.2)

Worker `stock-journal` is served at `https://stock-journal.kabalikm.workers.dev` (free plan, no custom domain).

```sh
npx wrangler login
npx wrangler r2 bucket create stock-journal-photos          # private; leave r2.dev URL disabled
npx wrangler hyperdrive create stock-journal --connection-string="<Neon main, direct host>"
# put the returned id into [[hyperdrive]] id in wrangler.toml (not a secret)
```

Neon: project db `neondb` (role `neondb_owner`) is production, behind Hyperdrive config `stock-journal`. Local dev and tests use Docker Postgres (`stock_journal`, `stock_journal_test`; P0.3). Use the **direct** host (no `-pooler`, no `channel_binding`); Hyperdrive pools for you. A `dev` Neon branch is optional.

### Secrets

Set with `npx wrangler secret put <NAME>`. Never commit them. For local dev put them in `.dev.vars` (see `.dev.vars.example`).

| Secret                 | Purpose                                           |
| ---------------------- | ------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | Google OAuth client id (P1.1)                     |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret (P1.1)                 |
| `ALLOWED_EMAILS`       | Comma-separated Google emails allowed to log in   |
| `SESSION_PEPPER`       | Random 32 bytes (base64) mixed into token hashing |

Non-secret vars live in `wrangler.toml` `[vars]`: `APP_ENV`, `UNLOCK_IDLE_MINUTES=15`, `SESSION_DAYS=90`.
Bindings: `PHOTOS` (R2) and `HYPERDRIVE`. All are typed in `src/server/env.ts`.
