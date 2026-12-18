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
