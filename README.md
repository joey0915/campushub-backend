# CampusHub

Multi-tenant campus resource management: students browse rooms, labs and
equipment, book time slots, and manage their bookings. Staff confirm them.
Each campus is a tenant, and no query can read across tenants.

The repository holds a TypeScript + Express + Mongoose REST API (`src/`), a
React + Vite client (`client/`), the contract types both share
(`shared/contract.ts`), and Jest and Playwright test suites. It was built
over CS 5500 Labs 1–12 by AI coding agents steered by [AGENTS.md](AGENTS.md).
The steering history is audited in
[docs/prompt-trajectory-report.md](docs/prompt-trajectory-report.md).

| Link                     | Where                                                                |
| ------------------------ | -------------------------------------------------------------------- |
| Live app (frontend)      | https://campushub-17st.onrender.com                                  |
| Live API health check    | https://campushub-17st.onrender.com/api/v1/health                    |
| Screencast (5 min)       | _Add the public video link here_                                     |
| API contract             | [docs/openapi.yaml](docs/openapi.yaml)                               |
| Agent rules              | [AGENTS.md](AGENTS.md)                                               |
| Prompt trajectory report | [docs/prompt-trajectory-report.md](docs/prompt-trajectory-report.md) |
| Security audit (Lab 10)  | [docs/security-audit.md](docs/security-audit.md)                     |

## What it does

- **Catalogue:** list resources, filtered by type (`ROOM`, `LAB`,
  `EQUIPMENT`) and availability.
- **Booking:** a student books a slot. An overlap with an active (`PENDING` or
  `CONFIRMED`) reservation of the same resource is rejected with `409
DOUBLE_BOOKING`, even when the requests arrive at the same moment.
- **Lifecycle:** `PENDING → CONFIRMED` (staff only), and `PENDING` or
  `CONFIRMED → CANCELLED`. Cancelling frees the slot at once.
- **My bookings:** a student sees all their reservations, cancelled ones
  included.
- **Security:** students and staff sign in with a password (`POST /auth/login`);
  every reservation operation needs the resulting JWT. The tenant and the
  caller come from the token, never from the request.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["React components"] --> Hooks["hooks/ (useResources, useReservations)"]
    Hooks --> Api["api/campushubApi.ts (axios)"]
  end
  Api -- "/api/v1 (Vite proxy in dev)" --> MW
  subgraph "Express API (src/)"
    MW["middleware: json 16kb, sanitizeRequest, authenticate"] --> Routes["routes/ (wiring only)"]
    Routes --> Ctrl["controllers/ (validation, status codes)"]
    Ctrl --> Svc["services/ (business rules, tenantId filters)"]
    Svc --> Models["models/ (Mongoose schemas)"]
    Ctrl -. "throws AppError" .-> Err["errorHandler (single, registered last)"]
  end
  Models --> DB[("MongoDB")]
  Contract["shared/contract.ts ↔ docs/openapi.yaml"] -.-> Api
  Contract -.-> Ctrl
```

Requests flow in one direction only:
`HTTP → routes → controllers → services → models → MongoDB`. Routes only wire
middleware to a controller. Controllers read the request, call exactly one
service and choose the status code. Services hold all business logic and all
database access, and never import Express. [AGENTS.md §3](AGENTS.md) defines
these boundaries, and §3a defines the client's
`component → hook → campushubApi.ts` flow.

```
├── src/                 # REST API
│   ├── app.ts / server.ts     # assembly / process bootstrap
│   ├── config/env.ts          # the only reader of process.env
│   ├── routes/ controllers/ services/ models/
│   ├── middleware/            # auth, sanitize, errorHandler, 404
│   ├── scripts/seed.ts        # npm run seed
│   └── test/                  # Jest harness (in-memory MongoDB)
├── client/              # React + Vite SPA (see client/README.md)
├── shared/contract.ts   # contract schemas, imported by src/ and client/
├── e2e/                 # Playwright BDD suite (*.feature + *.spec.ts)
├── docs/                # OpenAPI contract, steering logs, audits
└── .github/workflows/ci.yml   # lint, Jest, npm audit, auto-heal
```

## Local setup

### Requirements

- Node.js >= 20 (developed on v23.7.0) and npm >= 10
- MongoDB reachable at `MONGODB_URI`, for `npm run dev` only. The test suites
  start their own in-memory MongoDB.

### Standard Node (supported)

```bash
npm install
cp .env.example .env            # then edit it, see "Environment variables"
npm --prefix client install
```

Start MongoDB (macOS with Homebrew shown; any MongoDB at `MONGODB_URI`
works), then load the demo data:

```bash
brew tap mongodb/brew && brew install mongodb-community
brew services start mongodb-community
npm run seed
```

`npm run seed` resets the default tenant to six demo resources (Study Room 302
is `000000000000000000000101`, 3D Printer A is `000000000000000000000201`) and
deletes its reservations. Run it again for a clean demo.

Run the API and the client in two terminals:

```bash
npm run dev                      # API on http://localhost:3000
npm --prefix client run dev      # client on http://localhost:5173
```

Open http://localhost:5173. In development the client signs in as `user-456`
through `POST /auth/dev-token` (any student ID works with **Switch**), so `.env`
needs `AUTH_DEV_LOGIN=true`.

### Docker (production build)

Needs Docker Desktop (or any Docker Engine with Compose v2). The image is the
production build: `NODE_ENV=production`, password sign-in only, and one
process serving both the API and the client.

```bash
cp .env.example .env    # set JWT_SECRET (32+ chars) and SEED_DEMO_PASSWORD (12+ chars)
docker compose up --build
```

In a second terminal, load the demo data once (it lives in the `mongo-data`
volume until `docker compose down --volumes`):

```bash
docker compose run --rm app node dist/src/scripts/seed.js
```

Open http://localhost:3000 and sign in as `user-456` (student) or `staff-1`
(staff) with `SEED_DEMO_PASSWORD`.

## Deployment (Render + MongoDB Atlas)

The live app is the same Docker image on Render's free plan, described by
[render.yaml](render.yaml), with the database on MongoDB Atlas's free tier.

1. **Atlas:** create a free M0 cluster and a database user, and allow access
   from anywhere (`0.0.0.0/0`), because Render's free plan has no fixed IP. Copy
   the connection string and put a database name in it, e.g.
   `mongodb+srv://<user>:<password>@<cluster>/campushub`.
2. **Seed Atlas once** from your machine:
   `MONGODB_URI='<atlas uri>' SEED_DEMO_PASSWORD='<demo password>' npm run seed`.
3. **Render:** New → Blueprint, pick this repository, and enter `MONGODB_URI`
   when asked. Render generates `JWT_SECRET` and sets `PORT` itself.
4. Wait for the deploy, then check `https://<service>.onrender.com/api/v1/health`.

A free Render service sleeps after about 15 minutes without traffic, so the
first request after that takes up to a minute. The live app signs in as
`user-456` (student) or `staff-1` (staff); the demo password is shared with
reviewers separately and is not in this repository.

## Environment variables

### API (`.env` at the root, template in [.env.example](.env.example))

| Variable             | Default       | Notes                                                                                                                                             |
| -------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`           | `development` | `development`, `test` or `production`. Any other value stops the boot.                                                                            |
| `PORT`               | `3000`        | 1–65535.                                                                                                                                          |
| `API_VERSION`        | `v1`          | Routes are mounted at `/api/<version>`.                                                                                                           |
| `MONGODB_URI`        | _(required)_  | Mongoose connection string. In production a failed connection aborts startup.                                                                     |
| `DEFAULT_TENANT_ID`  | `default`     | Tenant of the public catalogue and of development tokens.                                                                                         |
| `JWT_SECRET`         | random        | At least 32 characters; **required in production**. Unset elsewhere, a random per-process secret is used, so tokens stop working after a restart. |
| `JWT_TTL_SECONDS`    | `3600`        | 1–86400.                                                                                                                                          |
| `AUTH_DEV_LOGIN`     | `false`       | `true` enables password-less `POST /auth/dev-token`. **The server refuses to start with it in production.**                                       |
| `SEED_DEMO_PASSWORD` | _(none)_      | Used by `npm run seed` only: the password of the demo accounts `user-456` and `staff-1`, 12–128 characters. Unset, they are seeded without one.   |
| `CLIENT_DIST_DIR`    | _(none)_      | Serve the built client from this directory at `/`. The Docker image sets it; leave it empty in development.                                       |

[src/config/env.ts](src/config/env.ts) is the only module that reads
`process.env`. It validates every variable at boot, so a bad value fails
immediately instead of on the first request. `.env` is gitignored and must
never be committed. Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Client (`client/.env`, optional, template in [client/.env.example](client/.env.example))

| Variable               | Default                 | Notes                                                                                                     |
| ---------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `CAMPUSHUB_API_ORIGIN` | `http://localhost:3000` | Where the Vite dev server proxies `/api`.                                                                 |
| `VITE_API_BASE_PATH`   | `/api/v1`               | API prefix, matching `servers[0].url` in the contract.                                                    |
| `VITE_AUTH_MODE`       | `dev`                   | `dev`: switch student via dev tokens. `password`: sign-in form for `POST /auth/login` (the Docker build). |

The client never sends a `tenantId`; the server resolves it.

## Scripts

| Command                 | Purpose                                                      |
| ----------------------- | ------------------------------------------------------------ |
| `npm run dev`           | API with hot reload (nodemon + ts-node)                      |
| `npm run build`         | Compile to `dist/`                                           |
| `npm start`             | Run the compiled build                                       |
| `npm run seed`          | Reset MongoDB to the demo catalogue                          |
| `npm test`              | **All suites:** Jest with the coverage gate, then Playwright |
| `npm run test:unit`     | Jest only (what CI runs)                                     |
| `npm run test:coverage` | Jest with the 80% coverage gate                              |
| `npm run test:e2e`      | Playwright in Chromium, Firefox and WebKit                   |
| `npm run typecheck`     | Type-check `src/`, `shared/` and `e2e/`                      |
| `npm run lint`          | ESLint with type-aware and security rules                    |
| `npm run verify`        | typecheck + lint + Prettier check                            |

The client has its own `dev`, `build`, `lint` and `typecheck` scripts; run
them with `npm --prefix client run <script>`.

## Tests

- **Unit and integration (Jest):** service tests in `src/services/__tests__/`,
  HTTP and fuzz tests through Supertest in `src/routes/__tests__/`, and
  security tests for auth, IDOR and injection. They run against
  `mongodb-memory-server`; the first run downloads a `mongod` binary. The
  coverage gate fails below 80% statements, branches, functions or lines
  across `src/services/` and `src/controllers/`.
- **End-to-end (Playwright):** Gherkin scenarios in
  [e2e/scenarios/reservation.feature](e2e/scenarios/reservation.feature)
  cover a successful booking, a double-booking conflict and an unavailable
  resource. Playwright starts its own API on an in-memory MongoDB (port 3100)
  and its own client (port 5174), so a running dev stack is never touched.
  Install the browsers once with `npx playwright install`.

```bash
npm test
```

**Known issue:** on macOS 27.2, Playwright's Firefox build cannot start
(`Could not find profile folder`), even after a forced reinstall. Chromium and
WebKit pass. See [docs/security-audit.md §5](docs/security-audit.md).

## CI/CD

[.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every push and
pull request to `main`:

1. **Lint and test:** `npm ci`, `npm run lint`, `npm run test:unit`.
2. **Dependency security scan:** `npm audit --audit-level=high` for both
   packages.
3. **Auto-heal:** runs only if the Jest step failed. It sends the failure log,
   the diff and the relevant source files to Claude, applies the returned patch
   (non-test `src/` files only), re-runs lint and Jest, and opens a
   `fix/auto-heal-<run_id>` PR. A human must audit and record the review before
   merging.
4. **Docker image smoke test:** `docker compose up --build --wait`, seed, then
   check health, the client page, password login, and that development tokens
   are off (404).

## Reservation API

The API is contract-first: [docs/openapi.yaml](docs/openapi.yaml) (OpenAPI
3.0.3) is authoritative, and `shared/contract.ts` declares its schemas once
for both server and client. All paths are under `/api/v1`.

| Operation                                                     | Auth         | Success | Errors                  |
| ------------------------------------------------------------- | ------------ | ------- | ----------------------- |
| `GET /health`                                                 | public       | 200     | —                       |
| `GET /resources` (optional `?type=ROOM`, `?isAvailable=true`) | public       | 200     | 400                     |
| `POST /auth/login`                                            | public       | 200     | 400, 401                |
| `POST /auth/dev-token` (only with `AUTH_DEV_LOGIN=true`)      | public       | 200     | 400, 404                |
| `POST /reservations`                                          | bearer       | 201     | 400, 401, 403, 409      |
| `GET /reservations/user/{userId}`                             | bearer       | 200     | 400, 401, 403           |
| `PATCH /reservations/{id}/confirm`                            | bearer STAFF | 200     | 400, 401, 403, 404, 409 |
| `PATCH /reservations/{id}/cancel`                             | bearer       | 200     | 400, 401, 403, 404, 409 |

Errors share one body, `{ "code": "...", "message": "..." }`, with codes such
as `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`,
`DOUBLE_BOOKING` and `INVALID_STATUS_TRANSITION`.

Rules the contract pins down:

- **Time** values are ISO 8601 with an explicit offset, returned in UTC.
  `endTime` must be later than `startTime`. Intervals are half-open, so
  back-to-back slots never conflict.
- **Concurrency:** five simultaneous identical bookings give exactly one `201`
  and four `409`s (optimistic compare-and-set on an internal
  `bookingVersion`). Status changes are single atomic updates.
- **Authorization:** a `STUDENT` books, lists and cancels only their own
  reservations; only `STAFF` confirms; staff act for anyone on their campus.
- **Login:** an unknown user, a user without a password and a wrong password
  all answer the same `401`, and each attempt costs one scrypt run. There is no
  per-account lockout or rate limit yet (no rate-limiting package is approved
  in AGENTS.md §2), so demo passwords should be long and random.
- **Validation:** unknown properties, read-only `id`/`status`, a `resourceId`
  that matches no resource, and `$`/dotted keys are all `400`.

Try it with `npm run dev` running and `AUTH_DEV_LOGIN=true`:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/dev-token \
  -H 'Content-Type: application/json' -d '{"userId":"user-456"}' | jq -r .accessToken)
STAFF=$(curl -s -X POST http://localhost:3000/api/v1/auth/dev-token \
  -H 'Content-Type: application/json' -d '{"userId":"staff-1","role":"STAFF"}' | jq -r .accessToken)
curl -i http://localhost:3000/api/v1/health
curl -i "http://localhost:3000/api/v1/resources?type=ROOM&isAvailable=true"
curl -i -X POST http://localhost:3000/api/v1/reservations \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"resourceId":"000000000000000000000101","userId":"user-456","startTime":"2026-12-20T10:00:00Z","endTime":"2026-12-20T11:00:00Z"}'
curl -i http://localhost:3000/api/v1/reservations/user/user-456 -H "Authorization: Bearer $TOKEN"
curl -i -X PATCH http://localhost:3000/api/v1/reservations/<id>/confirm -H "Authorization: Bearer $STAFF"
curl -i -X PATCH http://localhost:3000/api/v1/reservations/<id>/cancel -H "Authorization: Bearer $TOKEN"
```

Sending the same `POST` twice answers `409`:

```json
{
  "code": "DOUBLE_BOOKING",
  "message": "Resource is already reserved for this time slot."
}
```

The health check is a liveness probe: it always answers `200`, and reports
`"status": "degraded"` with `dependencies.database: "disconnected"` when
MongoDB is unreachable. Lint the contract with
`npx @redocly/cli lint docs/openapi.yaml`.

## Working with AI agents

All agent behavior is governed by [AGENTS.md](AGENTS.md), a tool-neutral
file. [CLAUDE.md](CLAUDE.md) imports it, so Claude Code, Cursor and Copilot
follow the same rules. Read it before contributing, human or agent. Agent
search is kept on source code by [.ignore](.ignore), [.cursorignore](.cursorignore)
and the read denials in [.claude/settings.json](.claude/settings.json)
(AGENTS.md §8).

## Project history

| Lab | Topic                                 | Record                                                               |
| --- | ------------------------------------- | -------------------------------------------------------------------- |
| 1   | Context engineering, AGENTS.md        | commit `16d59c6`                                                     |
| 2   | OpenAPI contract and endpoints        | [docs/openapi.yaml](docs/openapi.yaml)                               |
| 3   | 3-tier scaffolding on MongoDB         | commit `ba3eb8c`                                                     |
| 4   | Reservation lifecycle                 | [docs/lab4-steering-log.md](docs/lab4-steering-log.md)               |
| 5   | React client                          | [docs/lab5-steering-log.md](docs/lab5-steering-log.md)               |
| 6   | Refactoring and context optimization  | [docs/lab6-steering-log.md](docs/lab6-steering-log.md)               |
| 7   | Jest suite, coverage, race fix        | [docs/lab7-steering-log.md](docs/lab7-steering-log.md)               |
| 8   | CI with auto-heal                     | [.github/workflows/ci.yml](.github/workflows/ci.yml)                 |
| 9   | Playwright BDD E2E                    | [e2e/](e2e/)                                                         |
| 10  | Security audit and remediation        | [docs/security-audit.md](docs/security-audit.md)                     |
| 11  | Docker, password login, Render deploy | [Dockerfile](Dockerfile), [render.yaml](render.yaml)                 |
| 12  | Capstone audit and handoff            | [docs/prompt-trajectory-report.md](docs/prompt-trajectory-report.md) |
