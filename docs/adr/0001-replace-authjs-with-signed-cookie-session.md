# ADR 0001 — Replace Auth.js with a signed-cookie session

**Status**: Accepted
**Date**: 2026-11-26
**Supersedes**: research decision D4 (Auth.js v5 credentials provider)

## Context

The plan chose Auth.js v5 (credentials provider, Argon2id, JWT session) as the
authentication mechanism. During implementation the sign-in flow rejected correct
credentials, always reporting "invalid credentials" from the browser.

The failure was narrowed in steps:

1. The stored Argon2id hashes verified against the documented demo passwords using the
   same `@node-rs/argon2` call the app makes — all five demo accounts passed.
2. `/api/v1/health` confirmed the server process could see `DATABASE_URL` and
   `AUTH_SECRET` and reach PostgreSQL.
3. A temporary diagnostic endpoint that ran the lookup, `is_active` check, Argon2
   verification and role resolution **inside the Next server runtime** returned
   `ok: true` with `roles: ["methodologist"]`.

So every component of the check worked in the same process, while Auth.js still
reported failure. The remaining variable was the library's own wiring, which could
not be inspected or stepped through in this environment.

## Decision

Replace Auth.js with a small session layer:

- `src/auth/session.ts` — HMAC-SHA256-signed cookie (`tor_session`) carrying
  `uid`, email, display name, roles and expiry; verified in constant time against
  `AUTH_SECRET`; HttpOnly, SameSite=Lax, Secure in production, 8-hour lifetime.
- `src/auth/config.ts` — framework-free `authenticate()` and `resolveRoles()`, used by
  both the login action and the diagnostic endpoint, so the two cannot diverge.
- `src/auth/actions.ts` — server actions that verify credentials and issue/clear the
  cookie.
- `requireRole()` / `requireAuth()` are unchanged and still fail closed.

## Consequences

**Positive**

- The failure surface is ~110 lines of auditable code instead of a beta library's
  internals.
- The credential check is shared with the diagnostic endpoint, so "what login does"
  and "what the diagnostic reports" are literally the same function.
- The token algorithm is covered by a five-check verification script (round-trip,
  tampered payload, tampered signature, expiry, malformed input).

**Negative**

- We own session concerns Auth.js would have handled: rotation, revocation lists,
  multi-device sessions. None are required by the specification, but a future
  requirement for forced logout would need new work.
- Rollout of protected routes is manual: every route must call `requireRole()` or
  `requireAuth()`. The fail-closed default mitigates this.
- `next-auth` and its transitive dependencies are still installed and now unused;
  they should be removed.

## Alternatives considered

- **Debug Auth.js further.** Rejected: it required reproducing an opaque failure with
  no ability to run or introspect the server in this environment. Three rounds of
  inference produced no progress.
- **Keep Auth.js but bypass `signIn()`** — call `authorize` directly and mint a JWT
  with Auth.js's encoder. Rejected: it retains the dependency while discarding the
  part that was supposed to justify it.
- **Iron-session or a similar library.** Not chosen: the payload is four fields and a
  timestamp; a library would add a dependency for code that fits on one screen.
