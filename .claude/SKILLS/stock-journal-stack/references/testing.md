# Testing: Vitest, Workers pool, Playwright

| Type | Location                                     | Runner                                     | Hits                                                                           |
| ---- | -------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------ |
| Unit | `**/*.test.ts` (shared, web lib, worker lib) | Vitest (node/jsdom)                        | nothing external                                                               |
| API  | `worker/**/*.api.test.ts`                    | Vitest + `@cloudflare/vitest-pool-workers` | real Worker runtime, Docker Postgres via Hyperdrive local string, Miniflare R2 |
| E2E  | `e2e/*.spec.ts`                              | Playwright                                 | `wrangler dev` + built SPA + Docker Postgres                                   |

Scripts: `test` (unit + api), `test:unit`, `test:api`, `e2e`.

## TDD loop

Write the test, watch it fail for the right reason, write the minimum code, make it green, then refactor. For bugs, first write a test that reproduces the bug.

## Unit tests

- Test pure functions: money math, Zod schemas (valid and invalid cases), DTO mappers, `pruneBackups` logic, compression size math.
- Use table-driven tests (`it.each`) for decimal edge cases.

## API tests (Workers pool)

Use a Vitest workspace or `projects` so unit and API tests get different pools.

```ts
// vitest.api.config.ts
import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';
export default defineWorkersConfig({
  test: {
    include: ['worker/**/*.api.test.ts'],
    poolOptions: { workers: { singleWorker: true, wrangler: { configPath: './wrangler.jsonc' } } },
  },
});
```

The config API has changed between versions of `@cloudflare/vitest-pool-workers`. If this shape errors, check the installed version's README and update this file.

```ts
import { SELF, env } from 'cloudflare:test';
it('rejects unauthenticated', async () => {
  const res = await SELF.fetch('http://x/api/entries');
  expect(res.status).toBe(401);
});
```

- **DB:** use a separate `stock_journal_test` database on the Docker Postgres. Run migrations once in `globalSetup` with drizzle-kit migrate, and truncate tables in `beforeEach` (`TRUNCATE ... RESTART IDENTITY CASCADE`).
- **Auth helper:** `loginAs(email)` inserts a user and a session directly and returns the `Cookie` header. Don't go through Google in tests.
- **Google callback:** unit-test the callback logic by injecting a fake `exchangeCode`, so the arctic call stays behind a small interface.
- R2 is isolated per test file by the pool. Assert objects with `env.PHOTOS.get`.
- Required cases for every resource: 401 without a session, 404 for another user's id, 400 with the envelope on bad input, and the happy path.

## E2E (Playwright)

```ts
// playwright.config.ts
export default defineConfig({
  webServer: {
    command: 'npm run build:web && wrangler dev --port 8787',
    url: 'http://localhost:8787',
    reuseExistingServer: !process.env.CI,
  },
  use: { baseURL: 'http://localhost:8787', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'pixel7', use: { ...devices['Pixel 7'] } },
  ],
});
```

**Login in E2E:** a fixture seeds a user and session in the test DB and calls `context.addCookies([{ name: 'session', value: token, url: baseURL, httpOnly: true, secure: true, sameSite: 'Lax' }])`. Never add a login-bypass route to the app.

**Virtual authenticator (fingerprint):** Chromium only, via CDP. Both projects are Chromium-based.

```ts
export async function addVirtualAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return { cdp, authenticatorId };
}
```

Passkey flow spec:

1. Log in with the seeded session, add the virtual authenticator, and register a passkey from settings.
2. Clear cookies, choose "Sign in with fingerprint", and expect the dashboard.
3. Negative case: run `WebAuthn.setUserVerified({ authenticatorId, isUserVerified: false })`, and login must fail with a visible error.

Other E2E must-haves: create an entry with a decimal price and check the exact value on reload; upload a photo (use `setInputFiles` with a fixture JPEG, check the WebP request and that the thumbnail renders); export the zip (`page.waitForEvent('download')` and check the entries inside with fflate in the test).

Use `getByRole` and `getByLabel` locators. Don't use CSS selectors or `waitForTimeout`.
