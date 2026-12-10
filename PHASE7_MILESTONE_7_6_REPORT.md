# Phase 7.6 – Dashboard Statistics & Analytics

## Status

Implemented. Phase 7.7 was not started.

## Files changed

- `server/middleware/adminListValidation.js`
- `server/services/adminAnalyticsService.js` (new)
- `server/controllers/adminController.js`
- `server/routes/adminRoutes.js`
- `server/__tests__/admin.test.js`
- `client/src/pages/AdminDashboard.jsx`
- `client/src/pages/adminAnalytics.js` (new)
- `client/src/pages/adminAnalytics.test.js` (new)
- `client/package.json`
- `IMPLEMENTATION_ROADMAP.md`
- `FEATURE_STATUS.md`
- `BUG_TRACKER.md`
- `PHASE7_MILESTONE_7_6_REPORT.md` (new)

No `.env` files, credentials, or files under the unrelated nested `agent_platform` directory were accessed or changed.

## Implementation

- Preserved the existing `GET /api/admin/stats` response and behavior.
- Added admin-protected `GET /api/admin/analytics`, using the existing `protect` and `isAdmin` middleware.
- Added strict UTC `YYYY-MM-DD` validation. The endpoint defaults to the last 30 UTC calendar days, requires paired date bounds, caps inclusive ranges at 366 days, rejects invalid/reversed dates and unknown query parameters, and supports daily, weekly, and monthly intervals.
- Added bounded `createdAt` aggregation cohorts for users/hosts, listings, bookings, payment records, and reviews. The endpoint returns date-bucketed trends, status snapshots, and summary counts without returning user details, Stripe identifiers, or individual payment records.
- Kept payment-record amounts separated by currency. Their status is explicitly an as-of-now snapshot for records created within the selected period, not historical payment activity.
- Reported gross paid booking value in USD only for bookings created during the selected range that are currently marked paid. The response includes this calculation basis.
- Returned platform revenue as `{ amount: null, currency: null, status: 'not_tracked' }`. Listing `serviceFee` is not used as platform revenue.
- Extended the existing admin dashboard with UTC date-range and interval controls, analytics summary cards, booking and payment status breakdowns, currency-aware payment snapshots, and a selectable trend chart. Existing quick actions and all-time totals remain. The legacy paid-booking total is relabeled to distinguish it from platform revenue.
- Added loading, empty, error, and retry states. Added focused frontend tests for default UTC range construction, request parameters, and trend-value normalization.

## Verification results

| Command | Result |
|---|---|
| `server: npm test -- --runTestsByPath __tests__/admin.test.js -t "admin analytics"` | Passed: 1 suite, 3 analytics tests; 73 other tests skipped by the name filter |
| `server: npm test -- --runTestsByPath __tests__/admin.test.js` | Passed: 1 suite, 76 tests |
| `server: npm test` | Passed: 14 suites, 310 tests |
| `client: npm test` | Passed: 21 tests |
| `client: npm run build` | Passed: Vite transformed 1,677 modules |

The analytics route/integration tests use the project’s MongoDB Memory Server test setup. No live MongoDB, Stripe, Cloudinary, or deployment verification was performed.

## Compatibility and limitations

- `GET /api/admin/stats` remains unchanged for existing callers.
- Payment and refund lifecycle timestamps and immutable refund amounts are not available in the existing data model. Consequently, this implementation does not claim historical payment/refund activity and does not change payment lifecycle models.
- Payment statuses and amounts in analytics are current snapshots grouped by currency for payment records created during the selected range. A payment may have changed status after its creation.
- Gross paid booking value is a current-state calculation over bookings created in the selected range, not a historical cash-flow measure.
- Platform revenue is unavailable/not tracked. No database migration is required for this implementation.
- Production-scale query performance and database indexes should be reviewed against deployment data. No live database or query-plan verification was performed.
- The frontend test setup uses Node.js unit tests rather than a React component-rendering test framework.

