# Frontend: Svelte 5 + Vite SPA, PWA

## Svelte 5 rules

- Use **runes only**: `$state`, `$derived`, `$effect`, `$props`, `$bindable`. Don't use `export let`, `$:` or `on:click` (it's `onclick`).
- Use `$effect` only for real side effects (DOM, subscriptions). Compute values with `$derived`.
- Shared state goes in `.svelte.ts` modules that export rune-based classes or objects (for example `session.svelte.ts` with `user` and `load()`).
- A tiny router is enough (hash or `history` with a route table). Don't add SvelteKit, because this is a static SPA served by the Worker.
- Mobile first. Touch targets are at least 44px, and the layout must be tested at the Pixel 7 viewport.

## API client

- One `api.ts` wrapper around `fetch` with `credentials: 'same-origin'` and a JSON body. It parses the error envelope into a typed `ApiError`.
- On 401, clear the session state and route to `/login`.
- Parse responses with the shared Zod schema in dev (`import.meta.env.DEV`), so contract drift fails loudly.

## Forms

- Validate with the **same** Zod schema from `shared/schemas`. Show `error.flatten().fieldErrors` next to each field.
- Money inputs are `type="text" inputmode="decimal"`, never `type="number"` (which coerces to a float and breaks with some locales). Keep the value as a string and preview it with Decimal.
- Disable submit while the request is pending, so a double tap can't create two entries.

## Photo compression (canvas to WebP)

```ts
export async function compressImage(file: File, maxDim = 1600, quality = 0.8): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale),
    h = Math.round(bitmap.height * scale);
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h); // 2d context always exists on OffscreenCanvas
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/webp', quality });
}
```

- `imageOrientation: 'from-image'` respects EXIF rotation from phone cameras. Re-encoding also strips EXIF (including GPS), which is intended.
- Fall back to `HTMLCanvasElement.toBlob` if `OffscreenCanvas` is missing.
- Check `blob.type === 'image/webp'`. Some older Safari versions silently return PNG. Then fall back to `image/jpeg` at 0.85 and send the right content type.
- Compress before upload and show a progress state.

## Archive zip (fflate, in the browser)

- Fetch the entries JSON and each photo through `/api/photos/:id`, then build the zip with `zip()` (async, runs in a worker) or with `Zip` streaming for large sets.
- Use `level: 0` for WebP files (already compressed) and the default level for JSON and CSV.
- Layout: `journal.json`, `entries.csv`, `photos/<entryId>/<photoId>.webp`.
- Download with `URL.createObjectURL`, then revoke the URL.
- CSV money columns stay decimal strings.

## PWA (vite-plugin-pwa)

```ts
VitePWA({
  registerType: 'prompt', // show "Update available" and let the user reload
  manifest: {
    name: 'Stock Journal',
    short_name: 'Journal',
    display: 'standalone',
    start_url: '/',
    theme_color: '#0f172a',
    icons: [/* 192, 512, maskable */],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//],
    runtimeCaching: [], // app shell only - never cache /api or photos
  },
});
```

- The service worker caches **only the app shell**. API data and photos are private and per-user, so never cache them.
- Use `useRegisterSW` from `virtual:pwa-register/svelte` to show an update toast.
- When offline, show a clear "offline" banner. Don't queue writes.
- After deploying, check in the browser: a hard reload gets the new shell, and the update prompt appears on an installed PWA.
