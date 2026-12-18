import { Hono } from 'hono';

declare const __APP_VERSION__: string | undefined;

export const app = new Hono().basePath('/api/v1');

app.get('/health', (c) =>
  c.json({
    ok: true,
    version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev',
  }),
);

export default { fetch: app.fetch };
