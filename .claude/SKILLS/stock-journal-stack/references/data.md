# Data: Drizzle, migrations, money

## Schema conventions

- Table names are plural snake_case (`entries`, `entry_photos`, `sessions`, `passkeys`, `users`).
- Primary keys are `uuid('id').primaryKey().defaultRandom()`.
- Every table has `created_at timestamptz not null default now()`, plus `updated_at` where rows change.
- Use `timestamp(..., { withTimezone: true, mode: 'date' })` everywhere and store UTC.
- User-owned tables have `user_id uuid not null references users(id) on delete cascade` and an index that starts with `user_id`.
- Enums use `pgEnum` (for example `side: 'buy' | 'sell'`) and mirror a `z.enum` in shared.

## Money and quantities

Stock prices, quantities, fees, P&L and stop levels are all **decimals**.

| Layer              | Representation                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| Postgres           | `numeric(20, 8)` for prices and quantities, `numeric(20, 2)` for currency totals                   |
| Drizzle            | `numeric('price', { precision: 20, scale: 8 })`, which comes back as a `string` (keep it that way) |
| Worker / web logic | `Decimal` from `decimal.js`                                                                        |
| JSON over the wire | string, for example `"123.45000000"`                                                               |
| Zod                | `Decimal` string schema (below)                                                                    |

```ts
// shared/schemas/money.ts
export const DecimalString = z
  .string()
  .trim()
  .regex(/^-?\d{1,12}(\.\d{1,8})?$/, 'Invalid decimal');
export const PositiveDecimal = DecimalString.refine((s) => new Decimal(s).gt(0), 'Must be > 0');
```

```ts
// worker/lib/money.ts (also safe to import in web)
Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN });
export const d = (s: string | Decimal) => new Decimal(s);
export const toPrice = (x: Decimal) => x.toFixed(8);
export const toMoney = (x: Decimal) => x.toFixed(2);
// e.g. pnl = (exit - entry) * qty - fees
```

Rules:

- Never use `Number(x)`, `parseFloat`, `+x`, or `*` and `+` on amount strings.
- Do aggregates in SQL (`sum(numeric)` stays exact) or in Decimal, never with `reduce` on numbers.
- Formatting for display uses `Decimal#toFixed`, then `Intl.NumberFormat` only for grouping. Pass the string, not a float, if you need exactness (`formatToParts` on a string works in modern engines; otherwise split integer and fraction yourself).
- Every money function gets a unit test with edge cases: 0.1 + 0.2, negative values, large quantities, rounding at the 8th decimal.

## Migrations (drizzle-kit)

```ts
// drizzle.config.ts
export default defineConfig({
  schema: './worker/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL! }, // direct Neon URL in CI, Docker locally
  strict: true,
});
```

Scripts:

- `db:generate` runs `drizzle-kit generate --name <meaningful_name>`.
- `db:migrate` runs `drizzle-kit migrate`.
- `db:check` runs `drizzle-kit check` (in CI).

Workflow:

1. Edit `schema.ts`.
2. Generate with a descriptive name (`add_stop_level_to_entries`).
3. **Read the generated SQL.** drizzle-kit can turn a rename into a drop plus an add. Fix that by hand to `ALTER ... RENAME`.
4. Run the migration locally and run the tests.
5. Commit `drizzle/*.sql` and `drizzle/meta/*` together with the code.

Never:

- Use `drizzle-kit push` against Neon (it's fine only for a throwaway local DB).
- Edit a migration that has been merged to main.
- Make a breaking change in one step. Use expand and contract: add a nullable column, then backfill, then deploy code that writes it, then add `NOT NULL` in a later migration. Drop columns only after no deployed code reads them.

## Queries

- Prefer the Drizzle query builder. Use `sql\`\`` for aggregates and always use parameters, never string interpolation.
- Wrap multi-row writes in a transaction (`db.transaction(async (tx) => ...)`) so an entry and its photos are created atomically.
- Use keyset pagination: `where(or(lt(created_at, cursorTs), and(eq(created_at, cursorTs), lt(id, cursorId))))` ordered by `created_at desc, id desc`.
