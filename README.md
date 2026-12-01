# CampusHub

Multi-tenant campus resource management system. A backend REST API built with
TypeScript, Express, and Mongoose (`src/`), and a React + Vite client that
consumes it ([`client/`](client/README.md)).

CS 5500 semester project. Lab 1: context engineering & repository initialization.
Lab 2: executable specifications & OpenAPI contract design. Lab 3: architecture
scaffolding & boundary enforcement. Lab 4: reservation lifecycle endpoints and
the agent steering log in [docs/lab4-steering-log.md](docs/lab4-steering-log.md).
Lab 5: the React client in [client/](client/README.md), with its error-handling
audit in [docs/lab5-steering-log.md](docs/lab5-steering-log.md). Lab 6:
refactoring and context optimization, logged in
[docs/lab6-steering-log.md](docs/lab6-steering-log.md). Lab 10: security audit,
threat model and remediation in [docs/security-audit.md](docs/security-audit.md),
with the scan logs in [docs/security-scan-results.md](docs/security-scan-results.md).

## Agent context

All AI-agent behavior in this repository is governed by [AGENTS.md](AGENTS.md)
(the tool-neutral open standard). [CLAUDE.md](CLAUDE.md) simply imports it so
Claude Code, Cursor, and Copilot are all bound by the same rules. Read
`AGENTS.md` before contributing — human or agent.

To keep agent context on source code, [.ignore](.ignore) (ripgrep, so Claude
Code's search tools) and [.cursorignore](.cursorignore) (Cursor) hide build
output, dependencies, lockfiles, logs, and the historical lab logs, and
[.claude/settings.json](.claude/settings.json) denies Claude Code reads of
`.env`, `node_modules/`, `dist/`, and lockfiles (AGENTS.md §8).

## Requirements

- Node.js >= 20 (developed on v23.7.0)
- npm >= 10
- MongoDB running locally, or a connection string to a remote instance. The
  reservation API stores everything in it; only the health check works
  without it.

## Setup

```bash
npm install
cp .env.example .env
```

Then edit `.env` with your own values. `.env` is gitignored and must never be
committed.

Start MongoDB and load the demo data before testing (macOS with Homebrew shown;
any MongoDB reachable at `MONGODB_URI` works):

```bash
brew tap mongodb/brew && brew install mongodb-community
brew services start mongodb-community
npm run seed
```

`npm run seed` resets the configured tenant to the demo catalogue below and
deletes its reservations, so run it again for a clean test run.

## Scripts

| Command                 | Purpose                                           |
| ----------------------- | ------------------------------------------------- |
| `npm run dev`           | Start the API with hot reload (nodemon + ts-node) |
| `npm run build`         | Compile TypeScript to `dist/`                     |
| `npm start`             | Run the compiled build                            |
| `npm run seed`          | Reset MongoDB to the demo catalogue               |
| `npm run typecheck`     | Type-check with no emit                           |
| `npm test`              | Jest suites against an in-memory MongoDB          |
| `npm run test:coverage` | `npm test` plus the 80% coverage gate             |
| `npm run lint`          | ESLint, including type-aware rules                |
| `npm run format`        | Apply Prettier                                    |
| `npm run verify`        | typecheck + lint + format check (run before a PR) |

## Health check

```bash
npm run dev
# in another terminal:
curl -i http://localhost:3000/api/v1/health
```

```json
{
  "status": "ok",
  "service": "campushub-backend",
  "apiVersion": "v1",
  "environment": "development",
  "uptimeSeconds": 11,
  "timestamp": "2026-09-22T03:02:40.431Z",
  "dependencies": { "database": "connected" }
}
```

This is a **liveness** check: a reachable process always answers `200`. If
MongoDB is unreachable, `status` is `"degraded"` and `dependencies.database`
reports `"disconnected"` instead of the request failing. In development the API
also boots without MongoDB so routes that do not touch the database stay
testable; in production a failed database connection aborts startup.

## Reservation API

The API is contract-first: [docs/openapi.yaml](docs/openapi.yaml) (OpenAPI
3.0.3) was written before the code and is the authoritative contract.
[src/types/reservation.ts](src/types/reservation.ts) mirrors its schemas and
[src/routes/reservation.routes.ts](src/routes/reservation.routes.ts) wires its
operations under `/api/v1`.

| Operation                                                     | Success | Errors        |
| ------------------------------------------------------------- | ------- | ------------- |
| `GET /resources` (optional `?type=ROOM`, `?isAvailable=true`) | 200     | 400           |
| `POST /reservations`                                          | 201     | 400, 409      |
| `GET /reservations/user/{userId}`                             | 200     | 400           |
| `PATCH /reservations/{id}/confirm`                            | 200     | 400, 404, 409 |
| `PATCH /reservations/{id}/cancel`                             | 200     | 400, 404, 409 |

Lint the contract (Redocly runs through `npx`; it is not a project
dependency):

```bash
npx @redocly/cli lint docs/openapi.yaml
```

Behavior the contract pins down:

- **Storage** is MongoDB, through the Mongoose models in `src/models/`. IDs are
  ObjectIds; `npm run seed` loads fixed ones, e.g. `000000000000000000000101`
  (Study Room 302) and `000000000000000000000201` (3D Printer A).
- **Time** values are ISO 8601 date-times with an explicit offset (`Z` or
  `±HH:MM`), returned in UTC. `endTime` must be later than `startTime`.
- **Conflicts** use half-open intervals: a slot that overlaps an active
  (`PENDING` or `CONFIRMED`) reservation of the same resource is a `409`
  `DOUBLE_BOOKING`, while back-to-back slots are fine. New reservations start
  `PENDING`.
- **Lifecycle:** `PENDING → CONFIRMED`, and `PENDING` or `CONFIRMED →
CANCELLED`. Any other move is a `409` `INVALID_STATUS_TRANSITION`, and an
  unknown reservation id is a `404` `NOT_FOUND`. The status check is part of the
  update filter, so concurrent requests cannot both succeed. Cancelling frees
  the slot at once.
- **A student's reservations** are all of them, `CANCELLED` included, ordered
  by `startTime`.
- **Validation** failures are a `400` `VALIDATION_ERROR`: missing or malformed
  fields, read-only `id`/`status`, unknown properties, a `resourceId` that
  matches no resource, an empty `?type=`, or an `?isAvailable=` other than
  `true`/`false`. An unknown type such as
  `?type=STUDY_ROOM` matches nothing and returns `[]`.
- **Authentication (Lab 10):** every reservation operation needs
  `Authorization: Bearer <JWT>` (`401 UNAUTHORIZED` otherwise). A `STUDENT` may
  only book, list and cancel their own reservations; only `STAFF` may confirm,
  and STAFF may act for anyone on their campus (`403 FORBIDDEN`). With
  `AUTH_DEV_LOGIN=true` (never allowed in production), `POST /auth/dev-token`
  issues tokens for local development.
- **Tenancy:** authenticated requests use the token's tenant; the public
  catalogue uses `DEFAULT_TENANT_ID`. Clients can never choose the tenant.

Try it with `npm run dev` running and `AUTH_DEV_LOGIN=true` in `.env`:

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/dev-token \
  -H 'Content-Type: application/json' -d '{"userId":"user-456"}' | jq -r .accessToken)
STAFF=$(curl -s -X POST http://localhost:3000/api/v1/auth/dev-token \
  -H 'Content-Type: application/json' -d '{"userId":"staff-1","role":"STAFF"}' | jq -r .accessToken)
curl -i http://localhost:3000/api/v1/resources
curl -i "http://localhost:3000/api/v1/resources?type=ROOM&isAvailable=true"
curl -i -X POST http://localhost:3000/api/v1/reservations \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"resourceId":"000000000000000000000101","userId":"user-456","startTime":"2026-10-01T10:00:00Z","endTime":"2026-10-01T11:00:00Z"}'
curl -i http://localhost:3000/api/v1/reservations/user/user-456 -H "Authorization: Bearer $TOKEN"
curl -i -X PATCH http://localhost:3000/api/v1/reservations/<id>/confirm -H "Authorization: Bearer $STAFF"
curl -i -X PATCH http://localhost:3000/api/v1/reservations/<id>/cancel -H "Authorization: Bearer $TOKEN"
```

The first `POST` answers `201`:

```json
{
  "id": "6ac472da99227caf4851129f",
  "resourceId": "000000000000000000000101",
  "userId": "user-456",
  "startTime": "2026-10-01T10:00:00.000Z",
  "endTime": "2026-10-01T11:00:00.000Z",
  "status": "PENDING"
}
```

Sending it again answers `409` with the lab's `ErrorResponse`, a `code` and a
`message`:

```json
{
  "code": "DOUBLE_BOOKING",
  "message": "Resource is already reserved for this time slot."
}
```

### Contract audit (Lab 2 Part 3)

- **Route paths match the spec exactly.** `reservation.routes.ts` declares
  `/resources`, `/reservations`, `/reservations/user/:userId`,
  `/reservations/:id/confirm`, and `/reservations/:id/cancel`, mounted under
  `/api/v1`, the contract's server URL.
- **Status codes are typed per operation.** `ListResourcesResponses`,
  `CreateReservationResponses`, `ListUserReservationsResponses`, and
  `ReservationTransitionResponses` (confirm and cancel) map every status the
  contract declares to its body type, and each controller's `Response` is
  typed with its success entry (`200` or `201`). `400`, `404`, and `409` are
  thrown as `ValidationError`, `NotFoundError`, and `ConflictError`; anything
  unexpected becomes the central handler's `500`. `POST /reservations` uses
  exactly the lab's `201`, `400`, `409`, and `500`.
- **Request fields match the schema.** The body accepts exactly `resourceId`,
  `userId`, `startTime`, and `endTime`; the read-only `id` and `status` and
  any unknown property are rejected with `400`.

## Client (Lab 5)

With the API running, start the client from `client/`:

```bash
cd client
npm install
npm run dev   # http://localhost:5173, proxies /api to the backend
```

It browses and filters resources, books a slot with client-side validation,
and lists and cancels the student's reservations. Every async view has explicit
loading and error states: a double booking shows the 409 `DOUBLE_BOOKING`
alert, and a stopped API shows an "unreachable" alert with Retry. See
[client/README.md](client/README.md) and the audit in
[docs/lab5-steering-log.md](docs/lab5-steering-log.md).

## Tests (Lab 7)

```bash
npm test                 # or: npx jest --coverage
```

Jest + ts-jest + Supertest run against `mongodb-memory-server`, so no local
MongoDB is needed (the first run downloads a `mongod` binary). Service unit
tests live in `src/services/__tests__/`, HTTP integration and seeded fuzz tests
in `src/routes/__tests__/`, and the harness in `src/test/`. `--coverage`
fails below 80% statements, branches, functions, or lines across
`src/services/` and `src/controllers/`. See
[docs/lab7-steering-log.md](docs/lab7-steering-log.md).

## Architecture

Requests flow in one direction only. See [AGENTS.md §3](AGENTS.md) for the
enforced boundaries.

```
HTTP → routes → controllers → services → models → MongoDB
```

```
docs/
├── openapi.yaml                    # The API contract (source of truth)
├── lab4-steering-log.md            # Lab 4 agent failure-loop log
├── lab5-steering-log.md            # Lab 5 client log + error-handling audit
└── lab6-steering-log.md            # Lab 6 bloat audit + refactoring log
client/                             # React + Vite client (see client/README.md)
shared/
└── contract.ts                     # Contract schemas, imported by src/ and client/
src/
├── app.ts                          # Routers + middleware; DB connection shell
├── server.ts                       # Bootstrap: await DB, listen, shutdown
├── config/
│   ├── env.ts                      # The only module that reads process.env
│   └── database.ts                 # Mongoose lifecycle + connection state
├── routes/
│   ├── index.ts                    # Mounts feature routers under /api/v1
│   ├── health.routes.ts            # Wiring only
│   └── reservation.routes.ts       # Wiring for every contract operation
├── controllers/
│   ├── health.controller.ts        # req/res + status codes, no DB access
│   ├── resource.controller.ts      # Query validation → 200
│   └── reservation.controller.ts   # Body/param validation → 201 / 200
├── services/
│   ├── health.service.ts           # Business logic, no Express imports
│   ├── resource.service.ts         # Catalogue queries via ResourceModel
│   └── reservation.service.ts      # Double booking + status lifecycle
├── models/                         # Mongoose schemas + interfaces only
│   ├── Resource.model.ts
│   ├── Reservation.model.ts        # resourceId: ObjectId ref → Resource
│   └── User.model.ts
├── scripts/
│   └── seed.ts                     # npm run seed: demo catalogue
├── middleware/
│   ├── not-found.middleware.ts     # Unmatched routes → typed 404
│   └── errorHandler.ts             # The single error formatter
├── types/
│   ├── reservation.ts              # shared/contract.ts + per-operation types
│   └── health.types.ts
└── utils/
    ├── app-error.ts                # Typed domain errors
    ├── async-handler.ts            # Promise rejection → error middleware
    └── validation.ts               # JSON-object and ISO 8601 guards
```
