# Phase 6, Milestone 6.4: Review Moderation Effects

## Implementation

- The existing `PUT /api/admin/reviews/:id` route remains the only moderation endpoint and continues to require `protect` plus `isAdmin`. No public moderation endpoint or moderation feature was added.
- Review IDs and request bodies are validated. The existing actions `approve`, `reject`, `report`, and `unreport` are explicitly allowlisted; unsupported actions and extra request fields return HTTP 400.
- Approval/rejection and report/unreport use a conditional update keyed by the review's current state and a hidden `moderationRevision`. This prevents a stale request from overwriting a conflicting concurrent moderation change. Repeating an action is idempotent; if a competing request already applied the same desired state, the request treats it as complete.
- Conflicting stale actions return HTTP 409. A non-admin, including the guest who owns a review, is denied by the existing `isAdmin` route middleware.
- Public listing review reads and `reviewRatingService.js` include only `isApproved: true` reviews. Pending and rejected reviews are excluded; approved reviews contribute to average rating and count.
- Approve/reject operations await the shared rating recalculation service before returning success. Reporting/unreporting does not affect rating inclusion and does not trigger recalculation.
- Moderation changes only the moderation state/revision; review comment, rating, listing, booking, and guest ownership are preserved.

## Failure handling and limitations

If aggregate recalculation fails after a moderation change is saved, the endpoint returns an error instead of success. The moderation state may already be committed and the listing aggregate can remain stale until a successful recalculation runs. Retrying the same approve/reject action recalculates again; there is no transaction or repair queue.

The existing frontend admin screen already sends the supported actions and remains unchanged. No review deletion endpoint exists and none was added.

## Changed files

- `server/models/Review.js`
- `server/controllers/adminController.js`
- `server/__tests__/review.test.js`
- `server/__tests__/listing.test.js` (MongoDB startup hook timeout for reliable full-suite execution)
- `IMPLEMENTATION_ROADMAP.md`
- `BUG_TRACKER.md`
- `FEATURE_STATUS.md`
- `PHASE6_MILESTONE_6_4_REPORT.md` (new)

No client files changed.

## Tests and verification

- Focused review/admin integration suite: **1 suite, 48 tests passed**.
- Complete backend suite: **13 suites, 228 tests passed**.
- Coverage includes admin approval/rejection, guest and host denial, invalid actions, repeated and concurrent moderation, public visibility, aggregate recalculation, content/booking ownership preservation, and aggregate-write failure handling.
- Tests use MongoDB Memory Server. No live MongoDB was used.
- Frontend tests/build were not rerun because no client files changed.
- An initial full-suite attempt exceeded the listing suite's 5-second MongoDB startup hook. The hook timeout was raised to 30 seconds; the final full-suite run passed.

## Remaining risks

- Review state and listing aggregate are separate writes. A failed recalculation is surfaced as an error but does not roll back an already-saved moderation state; there is no automatic repair job.
- Concurrent moderation changes may return HTTP 409 and require the administrator to retry after reviewing the current state.
- Milestone 6.5 remains pending.
