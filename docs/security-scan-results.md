# Security Scan Results — Lab 10

Raw output of the scans behind [security-audit.md](security-audit.md), captured
on 2026-12-01 (UTC) on branch `feat/lab10-security` with Node 23.7.0 and
npm 10.9.2. Absolute paths are shortened to repository-relative ones.

| Scan                                      | Before                                             | After                                          |
| ----------------------------------------- | -------------------------------------------------- | ---------------------------------------------- |
| `npm audit` (root)                        | 2 high, 25 moderate                                | **0 high, 0 critical**, 19 moderate (dev-only) |
| `npm audit --audit-level=high` (root)     | exit 1                                             | **exit 0**                                     |
| `npm audit --omit=dev` (root, production) | 2 high (mongoose, body-parser are production deps) | **0 vulnerabilities**                          |
| `npm audit` (client)                      | 7 moderate                                         | **0 vulnerabilities**                          |
| `eslint-plugin-security` (recommended)    | 0 errors, 17 warnings                              | **0 errors**, 18 warnings (all triaged)        |

## 1. Dependency scan: before remediation

The two high-severity entries and the summary from `npm audit` at the root
(the 25 moderate entries are all in dev tooling; the 19 that remain are listed in
§2):

```text
body-parser  2.0.0 - 2.3.0
Severity: high
body-parser vulnerable to Denial of Service via trailing bytes after a compressed request body - https://github.com/advisories/GHSA-27r3-jxmh-p828
fix available via `npm audit fix`
node_modules/body-parser
mongoose  9.0.0 - 9.11.3
Severity: high
Mongoose: Connection-level sanitizeFilter not applied - https://github.com/advisories/GHSA-gg4r-jv3p-qx3c
Mongoose: Discriminator key values matching inherited properties (e.g. __t: 'constructor') bypass schema casting and can poison collections - https://github.com/advisories/GHSA-wr5m-5jph-8m96
Mongoose walks into inherited properties when hydrating, setting, and merging, allowing overwrites of built-in functions (denial of service) and shared schema state - https://github.com/advisories/GHSA-8332-j7wj-wjw4
Mongoose: Prototype pollution via Schema.prototype.virtual() - https://github.com/advisories/GHSA-6972-9mcm-vhwj
fix available via `npm audit fix`
node_modules/mongoose

27 vulnerabilities (25 moderate, 2 high)

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
```

## 2. Dependency scan: after remediation

### `npm audit` (root)

```text
# npm audit report

glob  9.0.0 - 14.0.5
Severity: moderate
Glob: AbortSignal cancellation bypass allows post-timeout filesystem traversal - https://github.com/advisories/GHSA-3g3m-2fjr-6pw4
Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern` - https://github.com/advisories/GHSA-qxr8-q827-836c
Depends on vulnerable versions of minimatch
fix available via `npm audit fix --force`
Will install jest@29.7.0, which is a breaking change
node_modules/glob
node_modules/test-exclude/node_modules/glob
  @jest/reporters  >=30.5.0
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  node_modules/@jest/reporters
  jest-config  >=30.5.0
  Depends on vulnerable versions of babel-jest
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-circus
  Depends on vulnerable versions of jest-runner
  node_modules/jest-config
    @jest/core  >=30.5.0
    Depends on vulnerable versions of @jest/reporters
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-config
    Depends on vulnerable versions of jest-resolve-dependencies
    Depends on vulnerable versions of jest-runner
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/@jest/core
    jest-cli  >=30.5.0
    Depends on vulnerable versions of @jest/core
    Depends on vulnerable versions of jest-config
    node_modules/jest-cli
      jest  >=30.5.0
      Depends on vulnerable versions of @jest/core
      Depends on vulnerable versions of jest-cli
      node_modules/jest
  jest-runtime  >=30.5.0
  Depends on vulnerable versions of @jest/globals
  Depends on vulnerable versions of @jest/transform
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of jest-snapshot
  node_modules/jest-runtime
    jest-circus  >=30.5.0
    Depends on vulnerable versions of @jest/expect
    Depends on vulnerable versions of jest-runtime
    Depends on vulnerable versions of jest-snapshot
    node_modules/jest-circus
    jest-runner  >=30.5.0
    Depends on vulnerable versions of @jest/transform
    Depends on vulnerable versions of jest-runtime
    node_modules/jest-runner
  test-exclude  >=7.0.0
  Depends on vulnerable versions of glob
  Depends on vulnerable versions of minimatch
  node_modules/test-exclude
    babel-plugin-istanbul  >=8.0.0
    Depends on vulnerable versions of test-exclude
    node_modules/babel-plugin-istanbul
      @jest/transform  >=30.5.0
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/@jest/transform
        jest-snapshot  >=30.5.0
        Depends on vulnerable versions of @jest/transform
        node_modules/jest-snapshot
          @jest/expect  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/@jest/expect
            @jest/globals  >=30.5.0
            Depends on vulnerable versions of @jest/expect
            node_modules/@jest/globals
          jest-resolve-dependencies  >=30.5.0
          Depends on vulnerable versions of jest-snapshot
          node_modules/jest-resolve-dependencies
      babel-jest  >=30.5.0
      Depends on vulnerable versions of @jest/transform
      Depends on vulnerable versions of babel-plugin-istanbul
      node_modules/babel-jest

minimatch  7.0.0 - 11.0.0
Severity: moderate
minimatch has potential denial of service via globparts amplification - https://github.com/advisories/GHSA-g3hv-75wg-m249
fix available via `npm audit fix --force`
Will install nodemon@3.1.11, which is a breaking change
node_modules/glob/node_modules/minimatch
node_modules/nodemon/node_modules/minimatch
node_modules/test-exclude/node_modules/glob/node_modules/minimatch
node_modules/test-exclude/node_modules/minimatch
  nodemon  >=3.1.12
  Depends on vulnerable versions of minimatch
  node_modules/nodemon

19 moderate severity vulnerabilities

To address issues that do not require attention, run:
  npm audit fix

To address all issues (including breaking changes), run:
  npm audit fix --force
exit 1
```

The non-zero exit above comes from the moderate entries. The CI gate uses
`--audit-level=high`:

### `npm audit --audit-level=high` (root): the CI gate

```text
$ npm audit --audit-level=high > /dev/null; echo "exit $?"
exit 0
$ npm audit --omit=dev
found 0 vulnerabilities
```

### `npm audit` (client)

```text
found 0 vulnerabilities
exit 0
```

## 3. Static analysis: `eslint-plugin-security`

### Before remediation (baseline, same rules)

```text

src/config/env.ts
  20:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
  28:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
  33:15  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection

src/controllers/reservation.controller.ts
  47:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection

src/routes/__tests__/reservation.fuzz.test.ts
  81:7  warning  Generic Object Injection Sink  security/detect-object-injection

src/routes/__tests__/reservation.routes.test.ts
  281:84  warning  Generic Object Injection Sink  security/detect-object-injection

src/scripts/auto-heal/apply-patch.ts
   76:40  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
   95:30  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
   98:5   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename
  102:3   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename

src/scripts/auto-heal/build-prompt.ts
  65:21  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  80:30  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  81:16  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  93:3   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename

src/scripts/auto-heal/editable-source.ts
  19:5  warning  Found existsSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename

src/services/reservation.service.ts
  100:37  warning  Generic Object Injection Sink  security/detect-object-injection

src/utils/validation.ts
  10:23  warning  Found non-literal argument to RegExp Constructor  security/detect-non-literal-regexp

✖ 17 problems (0 errors, 17 warnings)
```

### After remediation (`npm run lint`)

```text

src/config/env.ts
  30:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
  38:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection
  43:15  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection

src/controllers/reservation.controller.ts
  47:17  warning  Variable Assigned to Object Injection Sink  security/detect-object-injection

src/middleware/auth.ts
  31:3  warning  Potential timing attack, left side: true  security/detect-possible-timing-attacks

src/routes/__tests__/reservation.fuzz.test.ts
  84:7  warning  Generic Object Injection Sink  security/detect-object-injection

src/routes/__tests__/reservation.routes.test.ts
  300:84  warning  Generic Object Injection Sink  security/detect-object-injection

src/scripts/auto-heal/apply-patch.ts
   76:40  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
   95:30  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
   98:5   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename
  102:3   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename

src/scripts/auto-heal/build-prompt.ts
  65:21  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  80:30  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  81:16  warning  Found readFileSync from package "node:fs" with non literal argument at index 0   security/detect-non-literal-fs-filename
  93:3   warning  Found writeFileSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename

src/scripts/auto-heal/editable-source.ts
  19:5  warning  Found existsSync from package "node:fs" with non literal argument at index 0  security/detect-non-literal-fs-filename

src/services/reservation.service.ts
  108:47  warning  Generic Object Injection Sink  security/detect-object-injection

src/utils/validation.ts
  10:23  warning  Found non-literal argument to RegExp Constructor  security/detect-non-literal-regexp

✖ 18 problems (0 errors, 18 warnings)

exit 0
```

Each warning is triaged in [security-audit.md §2](security-audit.md#source-eslint-plugin-security-approved-for-lab-10):
all are false positives (constant keys or patterns) or already mitigated (the
auto-heal paths are allow-listed by `isEditableSource`). None is high severity.

## 4. Dynamic verification: attacks replayed with curl

Against the real server (`e2e/support/api-server.ts`: in-memory MongoDB, seeded,
`AUTH_DEV_LOGIN=true`, port 3200). `$ALICE` is user-456's token, `$MALLORY`
another student's, `$STAFF` a STAFF token.

```text
$ curl -s -X POST $B/reservations (no token)
{"code":"UNAUTHORIZED","message":"A valid bearer token is required."}  -> HTTP 401
$ curl -si -X POST $B/auth/dev-token -d {"userId":"user-456"} (headers)
HTTP/1.1 200 OK
Cache-Control: no-store
$ curl -s -X POST $B/reservations  (user-456 books for themself)
{"id":"6b0e4293a63233b15f7c163d","resourceId":"000000000000000000000101","userId":"user-456","startTime":"2026-12-10T10:00:00.000Z","endTime":"2026-12-10T11:00:00.000Z","status":"PENDING"}
$ curl -s -X PATCH $B/reservations/<id>/cancel  (mallory, IDOR attempt)
{"code":"FORBIDDEN","message":"You may only act on your own reservations."}  -> HTTP 403
$ curl -s $B/reservations/user/user-456  (mallory reads victim history)
{"code":"FORBIDDEN","message":"You may only act on your own reservations."}  -> HTTP 403
$ curl -s -X PATCH $B/reservations/<id>/confirm  (student confirms)
{"code":"FORBIDDEN","message":"This operation requires the STAFF role."}  -> HTTP 403
$ curl -s -X PATCH $B/reservations/<id>/confirm  (staff)
{"id":"6b0e4293a63233b15f7c163d","resourceId":"000000000000000000000101","userId":"user-456","startTime":"2026-12-10T10:00:00.000Z","endTime":"2026-12-10T11:00:00.000Z","status":"CONFIRMED"}  -> HTTP 200
$ curl -s -X POST $B/reservations  with {"userId":{"$ne":null}}  (NoSQL operator)
{"code":"VALIDATION_ERROR","message":"Request body key $ne is not allowed."}  -> HTTP 400
$ curl -s "$B/resources?type=ROOM&type=LAB"  (parameter pollution)
{"code":"VALIDATION_ERROR","message":"Query parameter type must be given once."}  -> HTTP 400
$ curl -s -X PATCH $B/reservations/<id>/cancel  (owner)
{"id":"6b0e4293a63233b15f7c163d","resourceId":"000000000000000000000101","userId":"user-456","startTime":"2026-12-10T10:00:00.000Z","endTime":"2026-12-10T11:00:00.000Z","status":"CANCELLED"}  -> HTTP 200
$ curl -s $B/reservations/user/user-456  (mallory, role edited to STAFF in payload)
{"code":"UNAUTHORIZED","message":"A valid bearer token is required."}  -> HTTP 401
```

## 5. Regression suite: `npx jest --coverage`

```text
----------------------------|---------|----------|---------|---------|-------------------
File                        | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
----------------------------|---------|----------|---------|---------|-------------------
All files                   |     100 |      100 |     100 |     100 |
 controllers                |     100 |      100 |     100 |     100 |
  auth.controller.ts        |     100 |      100 |     100 |     100 |
  health.controller.ts      |     100 |      100 |     100 |     100 |
  reservation.controller.ts |     100 |      100 |     100 |     100 |
  resource.controller.ts    |     100 |      100 |     100 |     100 |
 services                   |     100 |      100 |     100 |     100 |
  auth.service.ts           |     100 |      100 |     100 |     100 |
  health.service.ts         |     100 |      100 |     100 |     100 |
  reservation.service.ts    |     100 |      100 |     100 |     100 |
  resource.service.ts       |     100 |      100 |     100 |     100 |
----------------------------|---------|----------|---------|---------|-------------------
=============================== Coverage summary ===============================
Statements   : 100% ( 166/166 )
Branches     : 100% ( 80/80 )
Functions    : 100% ( 29/29 )
Lines        : 100% ( 164/164 )
================================================================================
Test Suites: 7 passed, 7 total
Tests:       155 passed, 155 total
Snapshots:   0 total
Time:        1.371 s
Ran all test suites.
```
