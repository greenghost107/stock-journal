import { Hono } from 'hono';
import type { Env } from './env';

declare const __APP_VERSION__: string | undefined;

export const app = new Hono<{ Bindings: Env }>().basePath('/api/v1');

app.get('/health', (c) =>
  c.json({
    ok: true,
    version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev',
  }),
);

export default { fetch: app.fetch };
