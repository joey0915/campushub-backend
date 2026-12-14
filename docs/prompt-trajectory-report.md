# Prompt Trajectory Report — CampusHub (Lab 12)

An audit of how the context file steered AI agents (Claude Code, governed by
[AGENTS.md](../AGENTS.md) through [CLAUDE.md](../CLAUDE.md)) across the
semester. Sources: `git log` of `main` (over 60 commits), the per-lab steering
logs in `docs/`, the Lab 10 [security audit](security-audit.md), and the
recorded Claude Code session transcripts for Labs 3–12.

## 1. Context rules evolution

### Lab 1 baseline vs. the final file

The Lab 1 file (`git show 16d59c6:AGENTS.md`) was 276 lines in 8 sections:
project context, a dependency allow-list, the strict
`routes → controllers → services → models` layering, typing/async/safety
standards, verification, commit format, a working agreement, and a
"quick reference" table of common violations. It described a **backend-only**
repository whose only checks were `typecheck` and `lint`.

The final file is about 480 lines. It changed in 18 commits, one or more per
lab, always in the same commit as the code that needed the rule (§7.6). The
largest changes:

| Area            | Lab 1                                      | Final                                                                                                                                                                            |
| --------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope           | "backend REST API only — no frontend code" | `src/`, `client/`, `e2e/`, `shared/contract.ts`, and the deployment (`Dockerfile`, `docker-compose.yml`, `render.yaml`)                                                          |
| Allow-list      | 1 table (backend runtime + lint)           | 5 tables, each tagged with the lab that approved it                                                                                                                              |
| Contract        | none                                       | `docs/openapi.yaml` is authoritative; contract first; lint exceptions only in `.redocly.lint-ignore.yaml`                                                                        |
| Shared types    | none                                       | `shared/contract.ts` declares each schema once                                                                                                                                   |
| Frontend        | none                                       | §3a: component → hook → `campushubApi.ts`, async state, `ErrorResponse.code` alerts                                                                                              |
| Tests           | none                                       | in-memory MongoDB, fixtures, contract guards, `it.failing` for known defects, role/label locators in E2E                                                                         |
| Security        | `tenantId` on every query                  | tenant and caller from the verified JWT, ownership checked in the same atomic update, `sanitizeRequest`, `AUTH_DEV_LOGIN` refused in production, password login on scrypt hashes |
| Verification    | typecheck + lint                           | typecheck, lint, build, Jest with 80% gate, Redocly, Playwright, client checks, curl and browser checks                                                                          |
| CI              | none                                       | lint + Jest + `npm audit` + a Docker image smoke test; auto-heal PRs need a recorded human audit                                                                                 |
| Context hygiene | none                                       | §8: `rg`/`fd` only, `.ignore`/`.cursorignore`, deny-reads in `.claude/settings.json`                                                                                             |
| Removed         | —                                          | the §8 quick-reference table (Lab 6), which only restated §3–§4                                                                                                                  |

### Rule additions that stopped failure loops

Each rule below was added after a specific incident. Without it, the agent
either looped on the same error or took a shortcut that broke another rule.

1. **Lint exceptions live in `.redocly.lint-ignore.yaml` (Lab 4).** The
   lab-mandated paths `/reservations/user/{userId}` and
   `/reservations/{id}/cancel` trip Redocly's `no-ambiguous-paths`. The easy
   fixes were to disable the rule globally or rename course-fixed paths. The
   rule forced one scoped, justified exception per path.
2. **Course-fixed filenames are named exceptions (Labs 2, 3, 6).** The course
   mandates `src/types/reservation.ts`, `errorHandler.ts` and PascalCase model
   files, which contradict the `kebab-case` `<entity>.<layer>.ts` rule. In
   Lab 6 the agent was about to create `errorHandler.ts` next to the existing
   `error-handler.middleware.ts`, which would have meant two error
   middlewares. Listing the exceptions explicitly ended the tug-of-war between
   the two rules.
3. **Per-lab allow-list tables and §3a (Lab 5).** The Lab 1 scope line made the
   whole React lab non-compliant. Because the file says "stop and say so", the
   agent stopped and asked for approval instead of silently adding React. The
   approval became a client-only allow-list and a frontend boundary section.
4. **The TypeScript pin applies to `client/` too (Lab 5).** The Vite template
   scaffolded TypeScript 6 and `oxlint`. Pinning `^5.9` everywhere kept the
   type-aware lint rules that enforce §4 working.
5. **`shared/contract.ts` declares each schema once (Lab 6).** Hand-kept copies
   of the contract types in `src/` and `client/` had already drifted in naming.
6. **Search with `rg`/`fd`, never `grep -r` (Lab 6).** The first measurement
   showed `.ignore` had no effect because subagents searched with `grep -r`.
   The original log had claimed otherwise without checking. The rule was
   corrected in place.
7. **Test-harness exceptions to "`process.env` only in `env.ts`" (Labs 7, 9).**
   The Jest harness and the E2E launcher must set `MONGODB_URI` before
   `env.ts` loads. Naming the two exceptions kept the harness from breaking the
   rule silently.
8. **`it.failing` for known defects (Lab 7).** When the suite exposed the
   double-booking race, the rule let the agent pin the bug without editing
   business logic inside a test-only change, and without deleting or skipping
   the test.
9. **Auto-heal PRs may not touch tests, and need a human audit (Lab 8).** An
   agent asked to make a red suite green can do it by weakening an assertion.
   The workflow rejects patches outside non-test `src/` files, and AGENTS.md
   requires the reviewer to record that the fix changed source code.
10. **Auth comes from the token, never from the request (Lab 10).** Earlier
    labs trusted `userId` from the body and path, which made every reservation
    an IDOR target. The rule also fixes where ownership is checked: inside the
    same atomic update, because §3 forbids a middleware that queries the
    database.
11. **Production signs in by password, and the image is proven in CI
    (Lab 11).** Deploying exposed a gap: the client could only sign in through
    password-less dev tokens, which `env.ts` refuses in production. The fastest
    fix was to relax that guard. §4 forbids it, and §2 rules out bcrypt and JWT
    packages, so the agent added `POST /auth/login` (contract first) on Node's
    own scrypt, with one 401 for every failure. The machine also had no Docker.
    §5 ("never report success you have not observed") meant `docker compose up`
    could not just be claimed to work, so a CI job now builds the stack, seeds
    it and logs in on every push.

## 2. Steering efficiency analysis

### Initial prompts

The transcripts show that every lab started with the same one-line prompt: the
lab PDF attached and _"按要求完成作业"_ ("complete the assignment as
required"). Later prompts were short decisions answering the agent's own
questions ("Keep all 3 browsers", "Approve", "Merge it"). The prompts were not
where the steering happened. AGENTS.md carried the constraints, and the
human's job was to answer the questions the file made the agent ask. Prompt
effectiveness therefore depended mostly on how current the context file was
when each lab began.

### Feature 1: Reservation conflict logic (Labs 2 → 4 → 7)

**How effective the initial prompts were.** "Implement the contract endpoints"
(Lab 2) produced a correct overlap rule on the first pass: half-open intervals,
only `PENDING`/`CONFIRMED` block a slot, and `409 DOUBLE_BOOKING`. The
contract-first rule did the work: the formula was in `docs/openapi.yaml` before
any code existed.

**Hallucinations and failure loops.**

- **Lost guarantee.** In Lab 2 the overlap check and the insert ran in one
  synchronous in-memory call, and the commit correctly said concurrent requests
  could not both claim a slot. Lab 3 moved storage to MongoDB as two queries.
  The agent flagged this as a "known limit" in the commit body, but nothing
  tested it. The guarantee quietly disappeared.
- **Context drift (Lab 4).** The Lab 3 contract filtered a student's list to
  active reservations, while Lab 4 asked for "all bookings". Adding cancel on
  top of the old filter would have made cancelled bookings vanish from the
  student's own list. The old contract was the agent's strongest context.
- **Green checks treated as proof (Lab 4).** `typecheck` and `lint` passed, and
  the agent was about to declare the layer done. Prettier, which only
  `npm run verify` runs, still failed.
- **The race surfaced (Lab 7).** A concurrency probe sent five identical
  bookings at once and committed 2–5 reservations for one slot in each of 10
  rounds.

**How behaviour was corrected without writing syntax.**

- Contract drift: by citing §3, _"change the spec, then the code … in the same
  pull request"_. The agent updated `openapi.yaml` first, then renamed the
  service to `listReservationsForUser`.
- False completion: by citing §5, _"Never report success you have not
  observed"_, so the formatter became part of "done".
- The race: the agent first pinned it with `it.failing` (§3 Tests), then asked
  whether to fix it. The human answered "你先修复 然后合并" ("fix it first,
  then merge"). The constraints did the design work. Transactions were rejected
  because local development runs a standalone `mongod` with no replica set. A
  new 409 code was rejected because the contract has none. The agent built an
  optimistic compare-and-set on an internal `bookingVersion` counter that is
  never serialized. Five parallel POSTs now give one `201` and four `409`s, and
  the suite passed five times in a row.

### Feature 2: Playwright BDD / E2E setup (Lab 9)

**How effective the initial prompt was.** One prompt produced the feature
file, the config, the launcher, and the spec in about 15 minutes of agent time.
The E2E rules that existed by then shaped them directly: role, label and text
locators only; state arranged through the public API; dedicated ports so a
developer's database is never touched.

**Hallucinations and failure loops.**

- **Skipping the approval gate.** The agent's first command tried to install
  `@playwright/test` and download three browsers in one step. The Claude Code
  permission layer denied it, because §2 requires a proposal before any new
  dependency. The agent then asked properly: package, download size, and the
  fact that the existing `mongodb-memory-server` would be reused.
- **Retry loop on Firefox.** Chromium and WebKit passed 6/6, but Firefox failed
  before any test ran (`Could not find profile folder`). The agent retried with
  a scratch `TMPDIR`, then outside its sandbox in the user's terminal, then
  after `npx playwright install --force firefox`. It failed the same way each
  time. The evidence pointed at the browser build on macOS 27.2, not the app.
- **Text from the handout vs. the real UI.** The lab's example Gherkin used
  wording the client does not render. Copying it would have produced scenarios
  that can never pass.

**How behaviour was corrected without writing syntax.**

- The denial plus §2 turned an install into a question. The human answered
  "Approve", and the agent recorded `@playwright/test` in the allow-list in the
  same commit (§7.6).
- After three identical Firefox failures, the agent stopped retrying and
  offered a choice. The human answered "Keep all 3 browsers" rather than hiding
  the failure. Firefox stayed in the config, and every report (PR #15, the
  Lab 10 audit, the follow-up commit `9d778f6`) lists it as not run, never as
  passing. That is §5 applied to a test infrastructure problem.
- §3 Tests ("locate elements by role, label or visible text only … a missing
  accessible name is fixed in the component") made the agent write the
  scenarios against the strings the UI actually shows, such as
  `Reserved Study Room 302` and the `DOUBLE_BOOKING` alert text.

## 3. Agentic SDLC reflection

At the start of the semester I expected an AI agent to be a faster way to type
code. By Lab 12 I had written almost no TypeScript myself. Over 60 commits the
agent produced the routes, services, React hooks, test harness, CI pipeline,
security fixes and the deployment. My work moved to three other places.

First, I became the **architect of constraints**. The most useful thing I wrote
was not a function but AGENTS.md. Every time the agent went wrong, the lasting
fix was a rule rather than a corrected line: contract first, one shared type
file, `rg` instead of `grep`, auth taken only from the token. A rule fixes that
class of mistake for every later session, and for any agent that reads the
file.

Second, I became the **decision maker at the gates**. The context file was
designed to make the agent stop and ask instead of guessing: approve Playwright
or not, transactions or optimistic locking, drop Firefox or report it honestly.
My prompts got shorter as the semester went on, but each answer carried more
weight, because it settled a trade-off the agent had already laid out with
evidence.

Third, I became the **auditor**. The most important bugs were not syntax
errors. They were guarantees that silently disappeared, like the
double-booking race when storage moved from memory to MongoDB, or claims that
were never checked, like `.ignore` affecting `grep`. Green lint and typecheck
did not catch them. Adversarial tests, curl runs against a real server, and the
rule "never report success you have not observed" did. I learned to distrust a
confident summary until I had seen the output behind it, and to treat a
reported failure, like Firefox, as more trustworthy than an unexplained pass.

Being a syntax writer means owning each line. Being an architect and auditor
means owning the system's guarantees: which ones exist, where they are
enforced, and how I would know if one broke. That is the part of the work that
did not get automated.
