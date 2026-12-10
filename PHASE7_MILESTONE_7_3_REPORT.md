# Phase 7, Milestone 7.3 – Listing Review and Lifecycle Controls

## Status

Completed. This milestone adds admin listing queues and lifecycle moderation, and enforces public listing visibility for search and direct detail requests. It does not implement Milestones 7.4–7.6.

## Files changed

- `server/controllers/adminController.js`
- `server/controllers/listingController.js`
- `server/middleware/adminListValidation.js`
- `server/middleware/auth.js`
- `server/routes/listingRoutes.js`
- `server/__tests__/admin.test.js`
- `server/__tests__/listing.test.js`
- `server/__tests__/stripeDisabled.test.js`
- `client/src/pages/AdminListings.jsx`
- `IMPLEMENTATION_ROADMAP.md`
- `FEATURE_STATUS.md`
- `BUG_TRACKER.md`
- `PHASE7_MILESTONE_7_3_REPORT.md`

No `.env` files or the unrelated nested `agent_platform` directory were accessed or modified.

## Implementation

### Admin listing management

- Added listing search across title, city, and host name/email.
- Added `pending`, `approved`, `suspended`, and `all` filters with the existing bounded pagination and allowlisted sorting contract.
- Kept the listing endpoint's array response body and added moderation metadata for the latest recorded action and optional reason.
- Updated the admin page with search/status/sort controls, host and moderation status, creation date, latest reason, pagination, confirmation before moderation, and success/error feedback.

### Moderation and audit

- Added explicit `approve`, `reject`, `suspend`, and `reactivate` state-setting actions.
- State changes use conditional MongoDB updates so competing requests cannot silently overwrite a different state. Invalid transitions return a conflict. Repeating an action whose target state is already present is idempotent and does not create an extra state-change audit entry.
- Optional reasons are validated and recorded through the existing `AdminAuditLog` infrastructure. Listing ownership and unrelated listing fields are not changed.
- Admin routes remain protected by the existing authentication and administrator authorization middleware.

### Public visibility

- Public search continues to require approved, available, non-suspended listings.
- Direct detail requests now apply the same visibility rule to anonymous and unrelated authenticated users; hidden listings return not found.
- Authenticated listing owners and administrators retain access to hidden listing details, preserving listing-management workflows.
- Optional authentication leaves requests without credentials public, while invalid supplied credentials are rejected.

## Verification

Commands were run from the project’s `server` and `client` directories. All results below are from the final run after the latest test and UI changes.

| Command | Result |
|---|---|
| `npm test -- --runTestsByPath __tests__/admin.test.js __tests__/listing.test.js` (server) | Passed: 2 suites, 111 tests |
| `npm test` (server) | Passed: 14 suites, 276 tests |
| `npm test -- --run` (client) | Passed: 18 tests, 0 failures |
| `npm run build` (client) | Passed: Vite transformed 1,675 modules |

The backend integration tests use MongoDB Memory Server. No live MongoDB migration, production database, deployment, Stripe, or Cloudinary verification was performed.

## Limitations and remaining risks

- Listing state and audit record writes are separate operations. If the audit write fails after the listing update, the API reports an error although the state may already have changed; the project has no transaction or repair queue for this case.
- The listing schema does not distinguish rejection from suspension in dedicated fields. The admin interface uses the latest audit action when available; legacy records without moderation audit history may not reveal whether an unapproved, suspended listing was rejected or suspended.
- Search uses escaped substring matching over listing and host fields. At larger data volumes, query performance should be monitored and indexes or a dedicated search strategy considered.
- The tests verify behavior against isolated MongoDB Memory Server instances, not production MongoDB deployment settings or live traffic.

## Required follow-up

Continue only after approval. Milestone 7.4 (booking and payment oversight) and later work remain out of scope.
