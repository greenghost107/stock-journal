# CI/CD and local dev

## Local dev

```yaml
# docker-compose.yml
services:
  db:
    image: postgres:16
    environment: { POSTGRES_USER: dev, POSTGRES_PASSWORD: dev, POSTGRES_DB: stock_journal }
    ports: ['5432:5432']
    volumes: ['./scripts/init-test-db.sql:/docker-entrypoint-initdb.d/init.sql'] # creates stock_journal_test
```

Steps:

1. `docker compose up -d`
2. `cp .dev.vars.example .dev.vars` and fill in the Google dev client and `ALLOWED_EMAILS`.
3. `DATABASE_URL=postgres://dev:dev@localhost:5432/stock_journal npm run db:migrate`
4. Run `npm run dev`, which starts `vite build --watch` for the web app and `wrangler dev` together, on one origin at `http://localhost:8787`.

The Google OAuth dev client needs the redirect URI `http://localhost:8787/api/auth/google/callback`. Set `RP_ID=localhost` and `APP_ORIGIN=http://localhost:8787` in `.dev.vars`.

Use Node 22, pinned in `.nvmrc` and `engines`. Use `npm ci` in CI.

## GitHub Actions

### `ci.yml`: on pull_request

Jobs (run in parallel where possible):

1. **lint:** `npm ci`, then `npm run lint`, then `npm run format:check`, then `npm run typecheck` (runs `tsc --noEmit` and `svelte-check`).
2. **test:** a `services: postgres:16` container with health check. Run `npm ci`, then `db:migrate` against the test DB, then `npm run db:check`, then `npm test`.
3. **e2e:** the same Postgres service. Run `npx playwright install --with-deps chromium`, then `npm run e2e`. Upload `playwright-report/` on failure.

Cache npm with `actions/setup-node` and `cache: npm`.

### `deploy.yml`: on push to main

```yaml
concurrency: { group: deploy-prod, cancel-in-progress: false }
jobs:
  checks: { uses: ./.github/workflows/ci.yml }   # reuse (ci.yml also has workflow_call)
  deploy:
    needs: checks
    environment: production
    steps:
      - npm ci
      - run: npx drizzle-kit migrate
        env: { DATABASE_URL: ${{ secrets.NEON_DIRECT_URL }} }
      - run: npm run build:web
      - uses: cloudflare/wrangler-action@v3
        with: { apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}, accountId: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}, command: deploy }
```

Rules:

- The order is **migrate, then build, then deploy**. Migrations must be backward compatible (`data.md`), because the old Worker runs against the new schema for a short window.
- `NEON_DIRECT_URL` is the **direct** (non-pooled) Neon connection string for migrations. The Worker always uses Hyperdrive.
- The Cloudflare API token is scoped to Workers Scripts:Edit, Workers R2:Edit and Hyperdrive:Edit for this account only.
- Runtime secrets (`GOOGLE_*`, `ALLOWED_EMAILS`) are set once with `wrangler secret put`, not in CI.
- Never deploy from a laptop. If you must, run `wrangler deploy` only from a clean main checkout after migrations.
- Branch protection on main requires CI to pass and blocks direct pushes.

## Lint and format

- ESLint flat config with `typescript-eslint` `strictTypeChecked`, `eslint-plugin-svelte` and `eslint-config-prettier`.
- Add a custom rule or `no-restricted-syntax` to ban `parseFloat` and `Number(` in `worker/` and `shared/` (money safety).
- Prettier with `prettier-plugin-svelte`. Format on commit is optional, and CI enforces `format:check`.
