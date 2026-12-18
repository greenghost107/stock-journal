# Storage (R2) and weekly backup

## Photos

Binding: `env.PHOTOS` (bucket `stock-journal-photos`, private, no public domain, no presigned URLs).

**Key scheme:** `users/<userId>/photos/<photoId>.webp`. The DB row `entry_photos(id, entry_id, user_id, r2_key, content_type, bytes, width, height, created_at)` is the source of truth, and the key is never built from user input.

**Upload** `POST /api/entries/:entryId/photos`:

1. Check that the entry belongs to the user (404 otherwise).
2. Accept `content-type` of `image/webp` or `image/jpeg` only. Reject anything over **5 MB** with 413 by reading `content-length` and also capping while streaming.
3. Run `await env.PHOTOS.put(key, c.req.raw.body, { httpMetadata: { contentType } })`. The body is streamed, so it's never buffered or decoded in the Worker (CPU budget).
4. Insert the DB row. If the insert fails, `PHOTOS.delete(key)`.

**Serve** `GET /api/photos/:photoId`:

1. Look up the row with `id` **and** `user_id`, and return 404 if it doesn't match.
2. Run `obj = await env.PHOTOS.get(row.r2Key)` and return 404 if it's null.
3. Return `new Response(obj.body, { headers: { 'content-type': row.contentType, 'cache-control': 'private, max-age=3600', etag: obj.httpEtag } })`. Honor `If-None-Match` with a 304.

**Delete:** delete the DB row and the R2 object in the same handler. When an entry is deleted, delete all of its photos (list the keys from the DB, not with an R2 prefix scan).

## Weekly backup (Cron Trigger)

The cron `0 3 * * 0` (Sunday 03:00 UTC) calls `scheduled`, which calls `runBackup(env)`.

```ts
export async function runBackup(env: Env) {
  const db = makeDb(env);
  const data = { version: 1, exportedAt: new Date().toISOString(),
                 users: ..., entries: ..., entryPhotos: ..., passkeys: [] /* never back up credentials or sessions */ };
  const gz = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'));
  const key = `backups/${new Date().toISOString().slice(0, 10)}.json.gz`;
  await env.PHOTOS.put(key, gz, { httpMetadata: { contentType: 'application/gzip' } });
  await pruneBackups(env, 4);
}

async function pruneBackups(env: Env, keep: number) {
  const { objects } = await env.PHOTOS.list({ prefix: 'backups/' });
  const old = objects.map(o => o.key).sort().reverse().slice(keep); // ISO dates sort lexically
  if (old.length) await env.PHOTOS.delete(old);
}
```

Rules:

- Back up **DB rows only**, not photo bytes. Photos already live in R2. Include `r2_key` so they can be relinked.
- Never back up `sessions`, `webauthn_challenges` or passkey public keys. Users re-enroll after a restore.
- Keys go under the `backups/` prefix in the same bucket. The photo-serve route can never reach them, because it only serves keys from `entry_photos` rows.
- Mind the CPU limit: if the data grows past a few MB, page through tables and stream the JSON instead of one `JSON.stringify`.
- Log the counts and the key with `console.log` so you can check with `wrangler tail`.
- Test it with `wrangler dev --test-scheduled`, then `curl "http://localhost:8787/__scheduled?cron=0+3+*+*+0"`.
- Write a unit test for `pruneBackups` (keeps the newest 4, does nothing with 4 or fewer) and an API-pool test that runs `runBackup` and checks that the object exists and gunzips to valid JSON.
- Keep a short `docs/restore.md` with steps to load a backup into a fresh DB, and do a test restore once.
