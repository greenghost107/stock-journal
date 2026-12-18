# Auth: Google OAuth (arctic), sessions, passkeys

Model: Google is the **identity** (first login and recovery). A passkey is the fast **fingerprint** login for an existing user on a device. Only emails in `ALLOWED_EMAILS` can ever get a user row.

## Tables

```
users(id, email unique, name, created_at)
sessions(id_hash text pk, user_id fk, expires_at, created_at, last_seen_at, user_agent)
passkeys(id text pk /* credential id, base64url */, user_id fk, public_key bytea,
         counter bigint, transports text[], device_name, created_at, last_used_at)
webauthn_challenges(id uuid pk, user_id fk null, challenge text, kind text, expires_at)
```

## Google OAuth flow (arctic)

```ts
const google = new Google(
  env.GOOGLE_CLIENT_ID,
  env.GOOGLE_CLIENT_SECRET,
  `${env.APP_ORIGIN}/api/auth/google/callback`,
);
```

`GET /api/auth/google`:

1. Generate `state = generateState()` and `verifier = generateCodeVerifier()`.
2. Build `url = google.createAuthorizationURL(state, verifier, ['openid', 'email', 'profile'])`.
3. Set cookies `oauth_state` and `oauth_verifier` with `HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=600`.
4. Redirect 302 to `url`.

`GET /api/auth/google/callback`:

1. Compare `state` with its cookie using a constant-time comparison. If it's missing or different, return 400.
2. Run `tokens = await google.validateAuthorizationCode(code, verifier)`, then `claims = decodeIdToken(tokens.idToken())`. The ID token came straight from Google over TLS in the code exchange, so decoding without verifying the signature is acceptable here.
3. Require `claims.email_verified === true`, and require the lowercased email to be in the allowlist. Otherwise redirect to `/login?error=not_allowed` and don't create a user.
4. Upsert the user, create a session, clear the OAuth cookies, and redirect to `/`.

Lowercase and trim the allowlist when parsing it, and compare lowercased emails.

## Sessions

```ts
const token = base64url(crypto.getRandomValues(new Uint8Array(32))); // to cookie
const idHash = hex(await crypto.subtle.digest('SHA-256', utf8(token))); // to DB
```

- Cookie: `session=<token>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000` (30 days).
- The middleware hashes the cookie, looks up a session that hasn't expired, and joins the user. **Sliding expiry:** if less than 15 days are left, extend it to 30 and re-set the cookie (at most once a day, to limit writes).
- Logout deletes the row and sets the cookie with `Max-Age=0`.
- Provide "Log out everywhere", which deletes all of the user's sessions.
- `Secure` stays on locally too, because browsers treat `http://localhost` as a secure context.

## CSRF

Cookies are `SameSite=Lax`, so cross-site POSTs don't carry them. As a second layer, mutating `/api/*` requests must pass Hono's `csrf()` middleware with `origin: env.APP_ORIGIN`. Never accept state-changing GETs.

## Passkeys (@simplewebauthn)

Config: `rpID = env.RP_ID` (the full workers.dev host, or `localhost` in dev), `rpName = 'Stock Journal'`, `expectedOrigin = env.APP_ORIGIN`. Never derive these from request headers.

**Register** (the user must be logged in):

1. `POST /api/auth/passkeys/register/options` runs `generateRegistrationOptions({ rpName, rpID, userName: email, userID: utf8(user.id), attestationType: 'none', excludeCredentials: existing.map(p => ({ id: p.id, transports: p.transports })), authenticatorSelection: { residentKey: 'required', userVerification: 'required' } })`. Store `options.challenge` in `webauthn_challenges` with a 5-minute TTL.
2. The browser runs `startRegistration({ optionsJSON })`.
3. `POST /api/auth/passkeys/register/verify` runs `verifyRegistrationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID: rpID, requireUserVerification: true })`. Then insert `registrationInfo.credential` (`id`, `publicKey`, `counter`, `transports`) and delete the challenge.

**Login** (no session needed):

1. `POST /api/auth/passkeys/login/options` runs `generateAuthenticationOptions({ rpID, userVerification: 'required' })` with an empty `allowCredentials` so discoverable credentials are used. Store the challenge with `user_id` null.
2. The browser runs `startAuthentication({ optionsJSON })`.
3. `POST /api/auth/passkeys/login/verify` looks up the passkey by `response.id` and runs `verifyAuthenticationResponse({ response, expectedChallenge, expectedOrigin, expectedRPID: rpID, credential: { id, publicKey, counter, transports }, requireUserVerification: true })`. On success, update `counter` and `last_used_at`, then create a session.

Rules:

- Each challenge is used once. Delete it on verify, whether it succeeds or fails.
- If the counter goes backwards when it isn't 0, reject the login and log it.
- Users can list, rename and delete their passkeys. If a passkey is lost, Google login still works.
- Show the fingerprint login button only when `browserSupportsWebAuthn()` is true.

## Tests to write

- Allowlist rejects an unknown email, and rejects `email_verified: false`.
- The session hash in the DB doesn't equal the cookie value.
- Expired sessions return 401, and sliding expiry extends the session.
- Another user's session can't read your entries (404).
- Passkey register and login E2E with a virtual authenticator (`testing.md`).
