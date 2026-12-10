# Phase 7 Milestone 7.1 — Admin API Safety and Shared List Contracts

## Status

Milestone 7.1 is implemented and verified. Milestones 7.2–7.6 have not been started.

## Implementation

- Every admin route continues to use the existing `protect` and `isAdmin` middleware.
- Added strict allowlists for admin list filters and sort fields, validated sort directions, rejected unknown query parameters, and rejected malformed pagination values.
- Admin list endpoints default to page 1 with 25 results, allow at most 100 results per page, and reject page numbers above 10,000.
- Added stable sorting with `_id` as the tie-breaker. List endpoints return the existing JSON array shape and provide `X-Page`, `X-Limit`, `X-Total-Count`, and `X-Total-Pages` headers. The headers are exposed through CORS for the frontend.
- User, listing, and review mutation IDs are validated before database lookup. Listing/review actions and optional reason fields are strictly validated.
- Admin user listings explicitly project only public/account-management fields; password hashes, reset credentials, token versions, and private avatar IDs are excluded.
- User suspension uses explicit `suspend` and `reactivate` actions in the admin UI. For compatibility, a request with no body retains the previous toggle behavior. Concurrent changes use a conditional update and return conflict if the target state changed.
- Added `AdminAuditLog` with administrator ID, action, entity type/ID, timestamp, and optional reason capped at 500 characters. Actual user, listing, and review state changes are recorded; idempotent requests and rejected operations do not create success-shaped audit entries.
- Admin user, listing, booking, and review pages now request bounded pages and show previous/next controls. Existing array response consumers remain compatible.
- No dependencies were added. `.env` was not accessed or changed.

## Files changed

### Backend

- `server/app.js`
- `server/controllers/adminController.js`
- `server/middleware/adminListValidation.js` — created
- `server/models/AdminAuditLog.js` — created
- `server/routes/adminRoutes.js`
- `server/__tests__/admin.test.js` — created
- `server/__tests__/review.test.js`

### Frontend

- `client/src/components/AdminPagination.jsx` — created
- `client/src/pages/AdminBookings.jsx`
- `client/src/pages/AdminListings.jsx`
- `client/src/pages/AdminReviews.jsx`
- `client/src/pages/AdminUsers.jsx`

### Documentation

- `IMPLEMENTATION_ROADMAP.md`
- `FEATURE_STATUS.md`
- `BUG_TRACKER.md`
- `PHASE7_MILESTONE_7_1_REPORT.md` — created

## Verification results

| Verification | Result |
|---|---|
| Focused admin/auth/review selection | 3 suites, 104 tests passed |
| Final focused admin integration suite | 1 suite, 31 tests passed |
| Final complete backend suite | 14 suites, 261 tests passed |
| Frontend test suite | 18 tests passed, 0 failed |
| Frontend production build | Passed; 1,675 modules transformed |

Admin integration tests use MongoDB Memory Server. They verify unauthenticated/guest/host access, invalid filters/actions/IDs/pagination/sorts, maximum limits, safe user fields, audit actor/action/reason, idempotent state changes, and audit-write failure behavior. An initial run exposed the default five-second MongoDB startup hook timeout; the new admin integration hook now uses 30 seconds, consistent with the existing listing integration suite.

## Compatibility

- Existing admin list endpoints still return JSON arrays; pagination data is added in headers rather than changing responses to an object envelope.
- Existing routes and response payloads for user suspension and listing/review moderation remain in place.
- The old no-body user suspension toggle remains supported for older callers, while the updated frontend sends explicit target actions.
- Pagination intentionally bounds results to a maximum of 100 per request. Older clients that assumed an unbounded list must follow the pagination headers to retrieve all records.

## Remaining risks and limitations

- Database state changes and audit inserts are not transactional. If audit persistence fails after a state update, the API returns an error rather than success, but the state may already have changed without an audit entry. A process failure between the update and audit insert has the same gap. Transactional coupling would require appropriate MongoDB transaction support and is not included here.
- A review moderation state change and its rating recalculation remain separate writes, following the Phase 6 design. A recalculation failure can leave the moderation state and its audit record committed while the API reports an error.
- Audit-log retention, access/reporting UI, and operational alerting are not implemented.
- Admin filters are available at the API boundary; richer search and queue workflows are reserved for later Phase 7 milestones.
- Tests use isolated MongoDB Memory Server. No live database, production deployment, or browser automation was performed.
