# CampusHub Security Audit — Lab 10

Threat model, OWASP Top 10 audit and remediation record for the CampusHub
backend (`src/`), its React client (`client/`) and the CI pipeline. The raw
scanner output is in [security-scan-results.md](security-scan-results.md).

| Item    | Value                                                                     |
| ------- | ------------------------------------------------------------------------- |
| Date    | 2026-11-30                                                                |
| Branch  | `feat/lab10-security`                                                     |
| Auditor | Course student, steering an AI coding agent (Claude Code)                 |
| Methods | `npm audit`, `eslint-plugin-security`, manual OWASP review, attack tests  |
| Result  | 0 high/critical findings open; 3 medium/low findings accepted or deferred |

---

## 1. Threat model

### Assets

1. **Reservations**: who holds which room, lab or equipment, and when. A
   student's booking history reveals their schedule and location.
2. **Slot availability**: anyone who can cancel or confirm a booking can deny
   service to a student, or keep a room for themselves.
3. **Tenant isolation**: one campus must never read or change another's data.
4. **Signing secret** (`JWT_SECRET`): whoever holds it can impersonate anyone.
5. **CI write token**: the Lab 8 auto-heal job can push branches and open PRs.

### Actors

| Actor                    | Capability before Lab 10                        |
| ------------------------ | ----------------------------------------------- |
| Anonymous network client | Could call every endpoint: there was no auth    |
| Authenticated student    | (no notion of identity existed)                 |
| Staff member             | (no notion of role existed)                     |
| Other campus (tenant)    | Isolated by `DEFAULT_TENANT_ID`, one per deploy |
| LLM output in the CI job | Proposes file edits applied by `apply-patch.ts` |

### Trust boundaries and data flow

```
browser ──► Vite proxy ──► Express: express.json ─► sanitizeRequest ─► routes
                                     │                                   │
                                     │          authenticate / requireRole
                                     ▼                                   ▼
                               errorHandler ◄── controllers ─► services ─► MongoDB
CI: Jest log + diff ─► Claude API ─► apply-patch.ts (allow-listed paths) ─► PR
```

Untrusted input crosses the boundary in four places: the request body, the
query string, the path parameters, and the `Authorization` header. The response
bodies the client receives are narrowed by type guards (Lab 5), so the server
is also untrusted from the client's side.

### STRIDE summary

| Threat                 | Example against CampusHub                                  | Control after Lab 10                              |
| ---------------------- | ---------------------------------------------------------- | ------------------------------------------------- |
| Spoofing               | Book or cancel as another student by sending their userId  | HS256 bearer token; identity read only from it    |
| Tampering              | Edit token payload to `role: STAFF`; `$ne` query operators | Constant-time signature check; `sanitizeRequest`  |
| Repudiation            | No record of who cancelled                                 | Out of scope (no audit log yet), see §5           |
| Information disclosure | Read any student's reservation history                     | Self-or-STAFF check on `GET /reservations/user/*` |
| Denial of service      | Cancel everyone's booking; oversized or compressed bodies  | Ownership check; 16 kB limit; body-parser 2.4     |
| Elevation of privilege | Student confirms own booking; prototype pollution          | `requireRole('STAFF')`; prototype keys rejected   |

---

## 2. Part 1: automated scanning

### Dependencies (`npm audit`)

| Package       | Range found                                   | Severity | Advisory                                                               | Fix                                     |
| ------------- | --------------------------------------------- | -------- | ---------------------------------------------------------------------- | --------------------------------------- |
| `mongoose`    | 9.0.0 – 9.11.3                                | High     | GHSA-gg4r-jv3p-qx3c, -wr5m-5jph-8m96, -8332-j7wj-wjw4, -6972-9mcm-vhwj | 9.13.1, floor `^9.13.1`                 |
| `body-parser` | 2.0.0 – 2.3.0                                 | High     | GHSA-27r3-jxmh-p828 (DoS via compressed body)                          | 2.4.0 (via `express`)                   |
| 25 dev tools  | jest/glob/minimatch/typescript-eslint/nodemon | Moderate | glob, minimatch ReDoS / traversal                                      | typescript-eslint 8.74 fixed; 19 remain |

Before: **2 high, 25 moderate** (root), 7 moderate (client).
After: **0 high, 0 critical, 19 moderate** (root), **0** (client).
`npm audit --omit=dev` (what production installs) reports **0**.

The 19 remaining moderates are all in the Jest 30 tree (via `glob`/`minimatch`)
and `nodemon`. `npm audit fix --force` would downgrade Jest to 29 and nodemon to
3.1.11, which breaks the Lab 7 harness. They are dev-only and never shipped, so
they are accepted (finding V-12) and CI now fails on any _high_ advisory.

### Source (`eslint-plugin-security`, approved for Lab 10)

`pluginSecurity.configs.recommended` is enabled in `eslint.config.mjs` for
`src/`, `shared/` and `e2e/`. Baseline: **0 errors, 17 warnings**. After the
changes: **0 errors, 18 warnings** (the new one is a false positive on
`auth.ts`). Every warning was triaged by hand:

| Rule                                  | Where                                                                            | Verdict                                                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `detect-object-injection` (×6)        | `env.ts`, controller `readField`, service `ALLOWED_TRANSITIONS[target]`, 2 tests | False positive: every key is a code constant or a typed union, never request data.                                                                                              |
| `detect-non-literal-fs-filename` (×9) | `src/scripts/auto-heal/*`                                                        | Mitigated: paths come from CLI args set by CI, or from LLM output that must pass `isEditableSource` (relative, normalized, no `..`, under `src/`, not a test) before any write. |
| `detect-non-literal-regexp` (×1)      | `utils/validation.ts`                                                            | False positive: the pattern is assembled from three constant strings; no input reaches it.                                                                                      |
| `detect-possible-timing-attacks` (×1) | `middleware/auth.ts:31`                                                          | False positive: `token === undefined` checks presence. The signature itself is compared with `crypto.timingSafeEqual`.                                                          |

---

## 3. Part 2: OWASP audit

### 3.1 NoSQL injection: `src/services/reservation.service.ts`

Every value that reaches a Mongoose filter was traced back to the request:

| Query input            | Origin                     | Narrowing before the query                                         |
| ---------------------- | -------------------------- | ------------------------------------------------------------------ |
| `_id`, `resourceId`    | path / body                | `OBJECT_ID_PATTERN` in the controller, then `new Types.ObjectId()` |
| `userId`               | path / body                | `typeof === 'string'` + `USER_ID_PATTERN`                          |
| `startTime`, `endTime` | body                       | `typeof === 'string'` + strict ISO 8601 check, then `new Date()`   |
| `type`, `isAvailable`  | query (`resource.service`) | must be one string; boolean only from the literals `true`/`false`  |
| `tenantId`             | server only                | env config or verified token, never request data                   |
| `status`               | server only                | constant `ALLOWED_TRANSITIONS` / `ACTIVE_RESERVATION_STATUSES`     |

`mongoose.set('strictQuery', true)` is on, no query uses `$where`, `$expr`,
`mapReduce` or a raw aggregation, and the models use `strict: 'throw'`.
**Result: no exploitable injection.** The existing test that sends
`startTime: { $gt: '' }` gets a 400. Two latent weaknesses remained (V-07, V-08):
safety depended on every future controller repeating these checks, and
`express.urlencoded({ extended: true })` would turn `userId[$ne]=x` into an
operator object for any controller that forgot.

`sanitizeFilter` was considered and rejected: it wraps _every_ `$`-object in
`$eq`, which would break the service's own `$in`/`$lt`/`$gt` filters.

### 3.2 Authorization and IDOR: `src/routes/reservation.routes.ts`

Before Lab 10, no route had any middleware between the path and the
controller, and the controller scoped everything to `env.defaultTenantId`:

| Operation                          | Who could call it | What an attacker could do                                      |
| ---------------------------------- | ----------------- | -------------------------------------------------------------- |
| `PATCH /reservations/{id}/cancel`  | Anyone            | **IDOR**: cancel any student's booking by id and take the slot |
| `PATCH /reservations/{id}/confirm` | Anyone            | Confirm their own pending booking, skipping staff approval     |
| `GET /reservations/user/{userId}`  | Anyone            | Read any student's full booking history (schedule, location)   |
| `POST /reservations`               | Anyone            | Book in another student's name, or fill a resource's calendar  |

Reservation ids are MongoDB ObjectIds: a timestamp plus a counter, so they are
guessable, not secret. **The IDOR was exploitable.**

### 3.3 `src/controllers/reservation.controller.ts`: OWASP review

The prompted analysis ("unhandled exceptions, parameter pollution, broken
access controls"):

- **Unhandled exceptions:** every async handler is wrapped by
  `asyncHandler`, and the one central `errorHandler` turns unknown errors into
  a generic 500. One gap was found: a body over `express.json`'s limit raised
  body-parser's `PayloadTooLargeError`, which fell through to the 500 branch and
  logged a stack trace (V-09).
- **Parameter pollution:** path params are single strings; body fields are
  `typeof`-checked, so arrays are rejected; `GET /resources` rejected a repeated
  `?type=`, but only because that one controller remembered to (V-10).
- **Broken access control:** see §3.2. The controller is where the caller's
  identity must be compared with the `userId` that the request names.

### 3.4 Prioritized findings

| ID   | Severity | OWASP 2021                         | Finding                                                                                 | Status   |
| ---- | -------- | ---------------------------------- | --------------------------------------------------------------------------------------- | -------- |
| V-01 | Critical | A07 Identification & Auth Failures | No authentication on any reservation operation                                          | Fixed    |
| V-02 | Critical | A01 Broken Access Control          | IDOR: any caller can cancel any reservation by id                                       | Fixed    |
| V-03 | High     | A01 Broken Access Control          | Any caller can list any student's reservations, or book in their name                   | Fixed    |
| V-04 | High     | A01 Broken Access Control          | No roles: anyone can confirm a reservation                                              | Fixed    |
| V-05 | High     | A06 Vulnerable Components          | `mongoose` 9.10: prototype pollution, sanitizeFilter bypass, discriminator poisoning    | Fixed    |
| V-06 | High     | A06 Vulnerable Components          | `body-parser` 2.2: DoS via trailing bytes after a compressed body                       | Fixed    |
| V-07 | Medium   | A03 Injection                      | `express.urlencoded({ extended: true })` parses `a[$ne]=` into operator objects         | Fixed    |
| V-08 | Medium   | A03 Injection / A08 Integrity      | No global guard against `$`, dotted or prototype keys; safety relies on each controller | Fixed    |
| V-09 | Medium   | A05 Misconfiguration / A09 Logging | 1 MB body limit; an oversized body becomes a logged 500 instead of a 400                | Fixed    |
| V-10 | Low      | A03 Injection (HPP)                | Repeated query parameters only rejected where a controller remembers to                 | Fixed    |
| V-11 | Low      | A01 Broken Access Control          | Tenant fixed per deployment, not tied to the caller                                     | Fixed    |
| V-12 | Low      | A06 Vulnerable Components          | 19 moderate advisories in dev-only tooling (Jest 30 tree, nodemon)                      | Accepted |
| V-13 | Medium   | A04 Insecure Design                | `Resource.isAvailable` is enforced by the client only; the API books unavailable items  | Deferred |
| V-14 | Low      | A04 Insecure Design                | No rate limiting on booking or token issue                                              | Deferred |

---

## 4. Part 3: remediation

### Authentication and authorization: `src/middleware/auth.ts`, `src/utils/jwt.ts` (V-01 – V-04, V-11)

- **Tokens:** HS256 JWTs carrying `sub` (userId), `tid` (tenant), `role`
  (`STUDENT` | `STAFF`), `iat` and `exp`. They are signed and verified with
  `node:crypto`, so no JWT package was added (AGENTS.md §2). Verification
  pins the algorithm (`alg: none` and algorithm confusion are rejected),
  compares the HMAC with `timingSafeEqual` before trusting any claim, requires
  an unexpired `exp`, validates every claim's shape, and caps the token at
  2 kB. Any failure is `401 UNAUTHORIZED`, never a 500.
- **`authenticate`** reads `Authorization: Bearer <JWT>` and stores the caller
  in a `WeakMap` keyed by the request object, so no header or body value can
  overwrite it. It guards each reservation route by name, so unknown paths
  still answer 404.
- **`requireRole('STAFF')`** guards `PATCH /reservations/{id}/confirm` (V-04).
- **`assertCanActForUser`**: a STUDENT may only `POST` a reservation for, or
  `GET` the list of, their own `userId`; STAFF may act for anyone on their
  campus (V-03). Otherwise `403 FORBIDDEN`.
- **Cancellation ownership (V-02)** cannot be decided from the request: the
  owner is in the database. The controller therefore passes the caller to
  `reservationService.cancelReservation`, which adds `userId` to the _same_
  `findOneAndUpdate` filter that cancels. A separate "load owner, compare, then
  update" step would leave a check-then-act race; this does not. A miss is
  reported as 404 (no such reservation on this campus), then 403 (someone
  else's), then 409 (wrong status).
- **Tenant (V-11):** authenticated operations use the token's `tid`. A STAFF
  token for `other-campus` cannot see or cancel this campus's reservations.
- **Configuration:** `JWT_SECRET` is required in production (≥ 32 chars).
  Elsewhere an unset secret is replaced by a random per-process key, so no
  default key exists in source. `AUTH_DEV_LOGIN=true` enables the
  password-less `POST /auth/dev-token`, used by the React client and the E2E
  suite. `env.ts` refuses to start with it in production. Token responses
  carry `Cache-Control: no-store`. The client keeps the token in memory only,
  never in `localStorage`.

### Input sanitization: `src/middleware/sanitize.ts` (V-07, V-08, V-10)

Registered in `app.ts` after `express.json` and before every router:

- Rejects any body key, at any depth (arrays included), that starts with `$`,
  contains `.`, or is `__proto__`, `constructor` or `prototype`.
- Rejects bodies nested deeper than 8 levels (no contract schema nests more
  than one).
- Rejects a query key starting with `$` and any query parameter given more
  than once (HTTP parameter pollution).
- Requests are **rejected with 400 `VALIDATION_ERROR`, not stripped**. The
  lab suggests stripping (`express-mongo-sanitize`), but that silently changes
  what the server acts on and is not on the allow-list. Rejecting is stricter,
  and Express 5's `req.query` is a read-only getter anyway.
- `express.urlencoded` was removed: the contract has no form bodies (V-07).

### Hardening (V-05, V-06, V-09)

- `npm audit fix` upgraded `mongoose` to 9.13.1 (declared floor `^9.13.1`),
  `body-parser` to 2.4.0, and `typescript-eslint` to 8.74.0. The new
  typescript-eslint rule `no-unsafe-class-instance-assignment` flags every
  Mongoose schema literal, so it is disabled for `src/models/**/*.model.ts`
  only, with the reason in `eslint.config.mjs`.
- The JSON body limit dropped from 1 MB to 16 kB, and `errorHandler` maps
  body-parser's `entity.too.large` to a 400, so oversized bodies are no longer
  logged as 500s.

### Contract (contract first, AGENTS.md §3)

`docs/openapi.yaml` gained the `bearerAuth` security scheme (global, with
`security: []` on `GET /resources` and `POST /auth/dev-token`), 401/403
responses on every reservation operation, the `Role`, `DevTokenRequest` and
`AccessToken` schemas, and the `UNAUTHORIZED`/`FORBIDDEN` error codes.
`shared/contract.ts` declares the new schemas once for both packages.

### CI

A new `security` job in `.github/workflows/ci.yml` runs
`npm audit --audit-level=high` for the backend and the client on every push
and PR. The `Lint` step already runs `eslint-plugin-security`.

---

## 5. Verification

| Check                                         | Result                                                                                       |
| --------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run typecheck`                           | Pass                                                                                         |
| `npm run lint`                                | 0 errors, 18 triaged warnings                                                                |
| `npm run build`                               | Pass                                                                                         |
| `npx jest --coverage`                         | 7 suites, 155 tests pass; 100% statements/branches/lines                                     |
| `npx @redocly/cli lint docs/openapi.yaml`     | Valid (4 pre-existing documented ignores)                                                    |
| `npm audit --audit-level=high` (root, client) | Exit 0, 0 high / 0 critical                                                                  |
| `client/`: typecheck, lint, build             | Pass                                                                                         |
| `npm run test:e2e`                            | chromium 3/3, webkit 3/3 pass; firefox: browser build can't launch on macOS 27.2 (see below) |
| Manual curl attacks                           | See [security-scan-results.md](security-scan-results.md) §4                                  |
| Manual browser check                          | Sign-in, booking, 409 alert, and "API unreachable" alert all work                            |

Every finding has a regression test in
`src/routes/__tests__/security.routes.test.ts` (401 for missing, forged,
expired, `alg: none` and role-tampered tokens; 403 IDOR cases; tenant
isolation through the token; the dev-token endpoint; sanitization) and
`src/services/__tests__/reservation.service.test.ts` (ownership at the service
layer).

**Firefox E2E:** on the audit machine (macOS 27.2.1), Playwright's Firefox
build (`firefox-1572`, Firefox 159.0, from `@playwright/test` 1.65.1, the
latest release) exits with "Could not find profile folder" before any page
loads. It fails the same way for a bare `firefox.launch()` with no app code,
after a forced `npx playwright install --force firefox`, with the temp dir's
real (`/private/var`) path, and when the binary is run directly with an
existing profile folder and a clean `HOME`. It is an incompatibility between
the browser build and this OS, unrelated to this change. Rerun the firefox
project once Playwright ships a newer Firefox build, or on another machine.

## 6. Residual risk and follow-ups

- **V-13 (Medium):** `POST /reservations` should refuse a resource whose
  `isAvailable` is `false`. That needs a new contract error code (e.g. 409
  `RESOURCE_UNAVAILABLE`), so it gets its own contract-first change.
- **V-14 (Low):** rate limiting and security headers need either new
  dependencies (`express-rate-limit`, `helmet`, which need approval) or custom
  middleware. They belong at the reverse proxy in production.
- **Dev tokens are an accepted risk:** `POST /auth/dev-token` issues a
  token for any user without a password, by design, for local work and tests.
  It is off by default, refused in production at boot, and documented in the
  contract. A real identity provider replaces it before any production use.
- **No audit trail** of who cancelled or confirmed (Repudiation in §1).
- **V-12:** revisit the moderate advisories when Jest 30 and nodemon ship
  patched `glob`/`minimatch`.
