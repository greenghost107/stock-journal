---
name: stock-journal-stack
description: Conventions and workflow for the stock-journal app (Hono on Cloudflare Workers, Neon Postgres via Hyperdrive, Drizzle, R2, Google OAuth + passkeys, Svelte 5 PWA, Vitest, Playwright, GitHub Actions). Use for any work in this repo - adding a feature, endpoint, table, migration, screen, test, auth change, backup or deploy fix - even when the stack is not named.
---

# Stock Journal Stack

A single Cloudflare Worker serves the JSON API under `/api/*` (Hono) and the Svelte 5 SPA as static assets. The data lives in Neon Postgres, reached through Hyperdrive, and photos go in a private R2 bucket. The app is for one person or a small allowlisted group and runs on the Workers **free plan**.

## Non-negotiables

1. **No JS floats for money or quantities.** Use `decimal.js` in code, Postgres `numeric` in the DB, and decimal **strings** on the wire. Don't use `Number()`, `parseFloat` or `+x` on an amount. Details are in `references/data.md`.
2. **Tests come first.** Write a failing test, then make it pass. Don't call a feature done until its unit, API and (for user flows) E2E tests pass.
3. **Each shape has one Zod schema**, kept in `shared/schemas/` and imported by both the Worker and the web app. Types are derived with `z.infer`, never hand-duplicated.
4. **Respect the free plan.** Requests get about 10ms of CPU. Don't use Node-only libraries (`fs`, `sharp`, `bcrypt`, native addons). Images are compressed and zips are built in the browser, never in the Worker.
5. **R2 stays private.** Photos are only reachable through an authed Worker route that checks ownership in the DB. Never use public URLs or presigned URLs.
6. **Never store raw session tokens.** The DB holds `sha256(token)` and the cookie holds the token.
7. **TypeScript `strict: true`.** No `any`. A non-null `!` needs a comment that says why.
8. **Every schema change ships as a committed drizzle-kit SQL migration.** Never edit a migration that has already been applied. Migrations run _before_ deploy, so they must be backward compatible (expand, then contract).

## Repo layout

```
worker/            Hono app (index.ts exports fetch + scheduled)
  routes/          one file per resource, mounted under /api
  db/              schema.ts, client.ts
  auth/            oauth.ts, sessions.ts, passkeys.ts, middleware.ts
  lib/             money.ts, errors.ts, r2.ts, backup.ts
shared/schemas/    Zod schemas + inferred types (API and web)
web/               Svelte 5 + Vite SPA (build -> web/dist)
drizzle/           generated SQL migrations (committed)
e2e/               Playwright specs + fixtures
wrangler.jsonc  drizzle.config.ts  vitest.config.ts  playwright.config.ts
```

Put unit tests next to the code (`*.test.ts`). Worker API tests go in `worker/**/*.api.test.ts`.

## Feature workflow (follow in order)

1. **Schema contract:** add or extend the Zod schema in `shared/schemas/`.
2. **Failing tests:** write a unit test for any pure logic (money math, validation) and an API test for the endpoint (`references/testing.md`).
3. **DB:** change `worker/db/schema.ts`, run `npm run db:generate`, review the SQL, then run `npm run db:migrate` locally (`references/data.md`).
4. **Route:** add the Hono handler with `zValidator`, auth middleware and an ownership check (`references/backend.md`).
5. **Make it green:** run `npm test`.
6. **UI:** add the Svelte 5 screen or component with runes, validated with the same Zod schema (`references/frontend.md`).
7. **E2E:** add a Playwright spec for any user-visible flow and run it on both projects.
8. **Gate:** `npm run lint && npm run typecheck && npm test && npm run e2e` must all pass before you call it done.

When asked to change existing behavior, find the test that covers it first and update the test before the code.

## Routing: read the reference for the layer you are touching

| Task touches                                                  | Read                           |
| ------------------------------------------------------------- | ------------------------------ |
| Hono routes, bindings, DB client, errors, wrangler config     | `references/backend.md`        |
| Tables, migrations, money/decimal handling, queries           | `references/data.md`           |
| Google login, allowlist, sessions, cookies, passkeys          | `references/auth.md`           |
| Svelte screens, forms, photo compression, zip export, PWA     | `references/frontend.md`       |
| Photo upload/serve, R2 keys, weekly backup cron               | `references/storage-backup.md` |
| Writing or fixing any test, Playwright, virtual authenticator | `references/testing.md`        |
| GitHub Actions, deploy, secrets, local dev setup              | `references/ci-deploy.md`      |

Read only the files you need. A cross-cutting feature usually needs `backend.md`, `data.md` and `testing.md`.

## Troubleshooting quick hits

- **`No such module "node:..."` or Buffer undefined:** check that `compatibility_flags: ["nodejs_compat"]` is in `wrangler.jsonc`.
- **Hyperdrive fails locally:** `localConnectionString` must be set on the Hyperdrive binding and point at Docker Postgres (`postgres://dev:dev@localhost:5432/stock_journal`).
- **OAuth callback says the state is missing:** the state and verifier cookies must be `SameSite=Lax` (not `Strict`), or the cross-site redirect from Google drops them.
- **WebAuthn `rpID` mismatch:** `workers.dev` is on the Public Suffix List, so `rpID` must be the full host `stock-journal.<account>.workers.dev`, and locally it must be `localhost`. Derive it from config, never from the request.
- **The deployed app looks stale:** the service worker is serving the old shell. Check `registerType` and the update prompt in `references/frontend.md`.
- **Error 1102 (CPU exceeded):** move work to the browser, paginate, or stream. Don't add heavier libraries.
- **Amount shows `0.30000000000000004`:** a float slipped in. Grep for `Number(`, `parseFloat` and arithmetic on amount fields.
- **Migration applied but deploy failed:** the old code is now running against the new schema. This is why migrations must be additive. Fix it forward and never roll back the DB by hand.
