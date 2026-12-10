# Phase 6, Milestone 6.2: Booking-Based Review Eligibility and Duplicate Prevention

## Implementation

- Review creation requires a valid booking ID and an authenticated user who owns that booking.
- The booking must be `completed` and have `paymentStatus: paid`; pending, confirmed, cancelled, unpaid, refunded, failed, and other ineligible states are rejected.
- A supplied `listingId` is validated and must match the booking. For compatibility, it remains optional; the review's listing is always derived from the verified booking.
- Review ratings accept finite numeric values from 1 through 5, including strict decimal strings, and reject malformed/out-of-range input.
- Comments must be strings, are trimmed, and must contain 1–1,000 characters.
- Only `rating`, `comment`, and optional `listingId` are accepted. Guest identity, booking reference, ownership, moderation fields, and other client-supplied fields are rejected. Guest and booking references are server-derived.
- Duplicate pre-checks return HTTP 409. A unique MongoDB index on `booking` is the authoritative concurrent-request guard; duplicate-key races also return HTTP 409.
- The old `{ listing, guest }` uniqueness constraint is removed from the schema. This allows a guest to review the same listing again after a separate eligible booking.
- The server refuses startup unless the booking-unique index is installed and the legacy unique listing/guest index has been removed. The migration is deliberately explicit rather than an automatic destructive index synchronization.

## Safe index migration

The migration script is [migrateReviewBookingIndex.js](./server/scripts/migrateReviewBookingIndex.js). It does not load `.env`; provide `MONGODB_URI` to its process using the deployment's secure environment/secret mechanism.

Run it from the `server` directory before deploying/starting the updated server:

```powershell
node .\scripts\migrateReviewBookingIndex.js
```

Procedure:

1. Take a verified database backup and run the script against the intended database.
2. The script checks for duplicate non-null booking references and malformed non-ObjectId booking references. If either exists, it prints the conflicting review/booking identifiers and exits before changing indexes or documents. Resolve conflicts through an approved data-reconciliation process, then rerun the script; the script never deletes or rewrites reviews.
3. If checks pass, it creates the unique partial `{ booking: 1 }` index for ObjectId references. The partial index preserves legacy reviews with missing/null booking references rather than treating them as duplicate null values.
4. Only after the new index is ready does it drop the old unique `{ listing: 1, guest: 1 }` index. It does not run `syncIndexes()` or perform broad index synchronization.
5. If an incompatible pre-existing booking index is found, the script stops and requests manual review rather than dropping it.
6. Deploy/start the application. Startup verifies the booking-unique index exists and blocks serving traffic if it is missing or the old uniqueness index remains.

The index migration was tested against isolated MongoDB Memory Server databases, including duplicate-reference, malformed-reference, legacy-missing-reference, and successful replacement scenarios. No live database migration was performed.

## Changed files

- `server/models/Review.js`
- `server/controllers/reviewController.js`
- `server/server.js`
- `server/scripts/migrateReviewBookingIndex.js` (new)
- `server/__tests__/review.test.js` (new)
- `IMPLEMENTATION_ROADMAP.md`
- `BUG_TRACKER.md`
- `FEATURE_STATUS.md`
- `PHASE6_MILESTONE_6_2_REPORT.md` (new)

No frontend files were changed.

## Tests

- Focused review suite: **1 suite, 36 tests passed**.
- Complete backend suite: **13 suites, 216 tests passed**.
- The tests use MongoDB Memory Server. Concurrent duplicate requests are exercised against the real MongoDB unique index in that isolated test database.
- Frontend tests/build were not rerun because this milestone did not change client files.
- No production database, `.env`, secrets, or live external services were accessed.

## Remaining limitations and risks

- Existing reviews with missing booking references are retained and excluded from the new booking-reference index. They cannot establish eligibility for future submissions and need a separate, approved reconciliation if they should be associated with bookings.
- Duplicate or malformed legacy booking references intentionally block migration and updated server startup until manually resolved.
- Existing rating recalculation remains outside this milestone; atomic rating updates and moderation effects remain scheduled for later Phase 6 milestones.
- No guest-facing review submission UI was found or changed in this milestone; review creation remains available through the existing authenticated API.
