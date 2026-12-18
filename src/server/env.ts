import type { Hyperdrive, R2Bucket } from '@cloudflare/workers-types';

/** Every binding, var and secret the Worker uses. */
export interface Env {
  // Bindings
  PHOTOS: R2Bucket;
  HYPERDRIVE: Hyperdrive;

  // [vars] in wrangler.toml (strings)
  APP_ENV: 'production' | 'development' | 'test';
  UNLOCK_IDLE_MINUTES: string;
  SESSION_DAYS: string;

  // Secrets (wrangler secret put / .dev.vars)
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  ALLOWED_EMAILS: string;
  SESSION_PEPPER: string;
}
