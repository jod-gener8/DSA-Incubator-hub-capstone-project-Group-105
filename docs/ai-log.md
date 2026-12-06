# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 1

### Prompt 1: domain core
- **What I asked:** No complete original prompt record was retained in this workspace.
- **What came back:** Domain inventory, waitlist queue, identifier generation, validation and terminal demo scripts.
- **What was wrong (or "nothing"):** The original Build 1 AI prompt history is missing. The existing code and tests document the final result, but not every prompt that produced it.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:** Not available as a saved prompt record; the implementation covers event search, sorting, merge sort and user stories.
- **What came back:** Domain search and sorting functions plus tests for filtering, stable sorting and backlog stories.
- **What was wrong (or "nothing"):** No separate AI prompt record was retained in this workspace. I will preserve future prompts in full.

### Prompt 2:
- **What I asked:** No additional prompt record was retained.
- **What came back:** No separate result record is available.
- **What was wrong (or "nothing"):** This section is intentionally left marked incomplete until the original prompt history is recovered.

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

## Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** The Build 4 prompt: an in-memory repository, event and booking services, a mock payment gateway, the API routes, `docs/api-examples.md` and API tests that start the real server.
- **What came back:** `src/repositories/memory.js`, `src/services/eventService.js`, `src/services/bookingService.js`, `src/lib/mockPaymentGateway.js`, `src/http/routes.js`, wiring in `src/server.js`, an error-code-to-status map in `src/http/app.js`, `docs/api-examples.md` and `test/api.test.js`.
- **What was wrong (or "nothing"):** In the Build 3 code, every DomainError came back as 400, so `SOLD_OUT` and `NOT_FOUND` would have had the wrong status; added one code-to-status map in `app.js`. The validation helpers lived privately inside `inventory.js`, so reusing them meant moving them to `src/domain/validation.js` rather than copying. Known gap left on purpose: two bookings at the same moment can both take the last seat (Build 5). *(My own review: add what you find when you read the code.)*
- **Rules I was unsure about:** whether `venue` is required (kept optional, as in Build 2); whether a stranger paying someone else's booking should get 403 or 404 (chose 403 `FORBIDDEN`); added `unpublish`, `GET /api/events/:id` and `GET /api/bookings/:reference`, which the prompt did not list but S04 and the curl examples need.

## Build 5

### Prompt 1: move to SQLite and reproduce the problem (docs/build-5.md)
- **What I asked:** `src/db/schema.sql` and `src/db/connection.js` on `node:sqlite`, a SQLite repository with the same methods as `memory.js`, `scripts/seed.js`, and `scripts/oversell-demo.js` firing 50 bookings at the last seat with `Promise.all`.
- **What came back:** The schema (users, events, ticket_tiers, bookings with PRIMARY KEY, FOREIGN KEY, UNIQUE and CHECK, including `CHECK (sold >= 0 AND sold <= capacity)`), `src/repositories/sqlite.js` with prepared `?` statements, the seed and oversell scripts, and `seed`/`oversell` in `package.json`.
- **What was wrong (or "nothing"):** The CHECK on `sold` did **not** catch the bug: every racing request saved `sold = 9 + 1 = 10`, so the column looked right while 50 bookings existed for 1 seat (a lost update). The demo had to count rows in `bookings`, not just read `sold`. SQLite also ignores FOREIGN KEY unless `PRAGMA foreign_keys = ON` is set on every connection. There is no signup yet, so bookings would fail their FOREIGN KEY on `users`; the repository inserts a bare user row the first time an id is seen (`INSERT OR IGNORE`).
- **Rules I was unsure about:** whether `users` should exist before Build 7 (kept it, with name, email and role empty for now).

### Prompt 2: fix it
- **What I asked:** Reserve seats with one atomic UPDATE and use the changed-row count; add `test/oversell.test.js`; show the demo before and after.
- **What came back:** `reserveSeats` and `releaseSeats` in both repositories, `bookingService.book` using `reserveSeats` instead of read-check-write, `cancel` using `releaseSeats`, and the oversell test. Demo before: 50 succeeded, 59 bookings for 10 seats. After: 1 succeeded, 49 `SOLD_OUT`, 10 bookings for 10 seats.
- **Why a lock variable or a second check does not work:** A second check reads the same stale number, because every request can read before any of them writes; checking twice only makes the gap smaller, not gone. A lock variable lives in one Node process, so a second server process (or a script writing to the same database) never sees it, and a forgotten unlock after an error blocks every later booking.
- **What was wrong (or "nothing"):** If saving the booking failed after the seat was taken, the seat stayed taken forever; added a `releaseSeats` in a `catch`. I checked that the test fails without the fix by putting the Build 4 lines back: all 4 oversell tests failed, then passed again with the fix. Known gap for Build 8: two cancel requests at the same moment could both pass the status check (refunds must release seats exactly once).

## Build 8

### Prompt 1: refunds, expiry and waitlists
- **What I asked:** Add a controlled clock and refund policy, paid cancellation and exactly-once refunds, timed unpaid holds, ordered waitlist offers, maintenance expiry, API routes and React UI controls.
- **What came back:** A Build 8 implementation with `calculateRefund`, mock refunds, compare-and-set booking cancellation, maintenance for expired bookings and offers, waitlist persistence, API routes, OpenAPI documentation and React cancellation/waitlist controls.
- **What was wrong (or "nothing"):** Several integration details needed correction: paid cancellations use the `refunded` state rather than `cancelled`, waitlist offers must reserve/hold the seat by incrementing `sold`, and the OpenAPI document needed sibling path entries rather than nested paths. The React refund preview also required awaiting the API result outside a state setter.
- **Rules I was unsure about:** Existing paid bookings in test data after their event start deliberately reject cancellation with `EVENT_STARTED`; an event-start check takes precedence over issuing a 0-refund. The hold time remains 10 minutes and timed offers remain 15 minutes as course implementation defaults.

### Prompt 2: debugging and Build 8 documentation
- **What I asked:** Identify Build 8 integration failures, fix the code, add a debugging exercise write-up and expand the AI log.
- **What came back:** Targeted fixes to OpenAPI path nesting, refund boundary expectations, waitlist test setup and a React state update.
- **What was wrong (or "nothing"):** The first implementation generated malformed nested OpenAPI paths and an invalid `await` inside a state-setter callback. Both were corrected and verified.
- **What was wrong (or "nothing"):** Final review found two race conditions not covered by the initial suite: an in-flight payment could finish after expiry, and a released seat could be offered twice to the same waitlist person. Both now use compare-and-set or pending-offer checks, with regression tests.
- **Rules I was unsure about:** The repair treated `EVENT_STARTED` as the correct cancellation result after the event begins, even though the refund would be zero, because the refund policy explicitly rejects started events.

## Build 6

### Prompt 1: plain HTML and JavaScript frontend
- **What I asked:** No complete original prompt record was retained in this workspace.
- **What came back:** The plain frontend under `public/`, with mock event data and API seams.
- **What was wrong (or "nothing"):** The implementation is not the final connected React UI; [public/js/api.js](/C:/Users/USER/das-2026-capstone-project/public/js/api.js) still uses mock data for the Build 6 stage.

## Build 7

### Prompt 1: authentication, roles and connected React frontend
- **What I asked:** No complete original prompt record was retained.
- **What came back:** Password hashing, signed login tokens, signup/login/me routes, role guards, ownership checks and the React app under `event-ui/`.
- **What was wrong (or "nothing"):** Authentication remains dependent on `AUTH_SECRET`; without it, a restart creates a new secret and invalidates existing sessions.

## Build 9

### Prompt 1: QR check-in, CI and security
- **What I asked:** Implement the Build 9 requirements in `docs/build-9.md`: private ticket-token signing, QR tickets, staff-only check-in with atomic duplicate prevention, security headers, per-IP rate limits, CI, security documentation and tests.
- **What came back:** Added HMAC-SHA256 ticket tokens, SQLite/memory compare-and-set check-in, React QR tickets and staff check-in, a static check-in form, security middleware, rate limiting, CI, `.env.example`, a security checklist and tests.
- **What was wrong (or "nothing"):** The repository did not contain the prompt's assumed `public/js/qr.js`; I used `qrcode.react` as a rendering black box instead. CSP also exposed an existing inline script in the API docs page; moved that code to `public/js/docs.js` and updated its bearer-auth configuration. Added regressions for concurrent check-in and response headers.
- **Rules I was unsure about:** No staff-to-event assignment table or API exists, so check-in requires an event ID and verifies ticket/event matching and staff role, but does not model event assignments. The project currently has no assignment user story. Camera decoding is not bundled; staff may use a keyboard QR scanner or paste decoded token text.

