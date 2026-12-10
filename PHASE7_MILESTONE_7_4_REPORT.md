# Phase 7, Milestone 7.4 – Booking and Payment Oversight

## Status

Completed. The milestone adds protected read-only booking and payment history APIs and admin pages. It does not implement Milestones 7.5 or 7.6.

## Files changed

- `server/controllers/adminController.js`
- `server/routes/adminRoutes.js`
- `server/middleware/adminListValidation.js`
- `server/__tests__/admin.test.js`
- `client/src/pages/AdminBookings.jsx`
- `client/src/pages/AdminPayments.jsx`
- `client/src/App.jsx`
- `client/src/pages/AdminDashboard.jsx`
- `IMPLEMENTATION_ROADMAP.md`
- `FEATURE_STATUS.md`
- `BUG_TRACKER.md`
- `PHASE7_MILESTONE_7_4_REPORT.md`

No `.env` files or the unrelated nested `agent_platform` directory were accessed or modified. The existing payment routes, webhook logic, models, and Stripe lifecycle were not changed.

## Implementation

### Booking oversight

- Expanded `GET /api/admin/bookings` with validated filters for booking status, payment status, guest ID, listing ID, and check-in date range.
- Added search across booking IDs, guest name/email, and listing title/city.
- Date bounds are strict `YYYY-MM-DD` values interpreted as inclusive UTC calendar dates for check-in.
- Retained bounded pagination and allowlisted sorting; the response remains an array with the existing pagination headers.
- Added a safe booking projection for the admin view, with only guest name/email and listing title/city populated. Stripe session and payment-intent identifiers are excluded.
- Reworked the booking page with search, filters, sorting, pagination, loading, empty, error, and retry states. Booking status and payment status are visibly separate.

### Payment oversight

- Added protected, read-only `GET /api/admin/payments`, backed by existing `Payment` records.
- Supports payment status, three-letter currency, related booking ID, guest ID, payment-created date range, and search by payment/booking ID, guest, listing, currency, or status.
- Uses the same bounded pagination and allowlisted sorting contract and safe inclusion projection. Stripe IDs, receipt URLs, payment method data, and unnecessary payment user fields are not returned.
- Populates the related booking with limited dates/status/amount information, listing title/city, and guest name/email.
- Adds `bookingPaymentStatus` and `statusMismatch` to each payment response. A payment status is normalized for comparison (`succeeded` → `paid`, `pending` → `unpaid`; other statuses map to the corresponding booking payment status).
- Added the admin payment-history page and a dashboard link. Mismatches are highlighted for investigation; no mutation controls were added.

Both endpoints use `protect` and `isAdmin`. These are GET-only oversight operations and do not write booking/payment data or alter Stripe webhook, idempotency, cancellation, or refund behavior.

## Verification

All commands were run from the project’s `server` or `client` directory.

| Command | Result |
|---|---|
| `npm test -- --runTestsByPath __tests__/admin.test.js __tests__/payment.test.js` (server) | Passed: 2 suites, 81 tests |
| `npm test` (server) | Passed: 14 suites, 293 tests |
| `npm test -- --run` (client) | Passed: 18 tests, 0 failures |
| `npm run build` (client) | Passed: Vite transformed 1,676 modules |

Admin integration tests use MongoDB Memory Server. Tests cover unauthenticated/guest/host rejection, search and filters, date validation/bounds, pagination and sorting, refunded and mixed-currency records, safe projections, mismatch flags, and unchanged booking/payment records after reads. No live MongoDB, Stripe, or deployment verification was performed.

## Remaining risks and limitations

- A mismatch compares each payment record with the booking’s current payment status. Older attempts can therefore be flagged even when the current booking reflects a later successful attempt; the flag is investigative, not proof of an accounting error.
- Search over associated guest/listing data requires additional lookups. Query performance should be monitored as records grow; database indexing or a dedicated search strategy may be needed at scale.
- Check-in date filtering does not independently filter by check-out date. Payment date filtering uses the payment record’s `createdAt`.
- Existing Stripe/payment behavior was regression-tested locally, but no live Stripe account or production deployment was exercised.

No further Phase 7 milestone was started.
