# SapphireIQ Stays Bug Tracker

## Open Critical Bugs

| ID | Area | Status | Description | Required Verification |
|---|---|---|---|---|
| BUG-001 | Testing | COMPLETED | No project test files existed; Jest/Supertest now execute actual project tests successfully. | Backend test suite passes |
| BUG-002 | Booking | COMPLETED | Per-night reservation records use a unique listing/night index; the server waits for index creation before listening. | MongoDB Memory Server concurrent request test |
| BUG-003 | Payment | COMPLETED | Verify endpoint binds the session to the authenticated booking owner and validates Stripe metadata. | Unauthorized/session mismatch tests |
| BUG-004 | Cancellation | COMPLETED | Paid cancellations request idempotent Stripe refunds and do not claim a refund before Stripe accepts it. | Refund success/failure/retry tests |
| BUG-005 | Confirmation | COMPLETED | Confirmation UI renders server-verified payment and booking states instead of assuming success. | Frontend state tests and backend ownership tests |
| BUG-006 | Startup | COMPLETED | Startup now validates configuration and awaits MongoDB before listening. | Placeholder startup rejection and readiness tests |
| BUG-029 | Stripe startup | COMPLETED | Stripe configuration was evaluated before dotenv loaded `.env`, leaving configured Stripe disabled. Bootstrap imports now load dotenv first. | ESM bootstrap-order, enabled/disabled config, and disabled-endpoint tests |

## Open High/Priority Bugs

| ID | Area | Status | Description | Required Verification |
|---|---|---|---|---|
| BUG-007 | Booking | COMPLETED | Booking dates require valid YYYY-MM-DD values, UTC normalization, checkout after check-in, and non-past check-in. | Isolated MongoDB-backed route tests |
| BUG-008 | Booking | COMPLETED | Booking guest count must be a positive whole number and not exceed listing capacity. | Isolated MongoDB-backed route tests |
| BUG-009 | Booking/Reviews | COMPLETED | Eligible confirmed and paid bookings now transition automatically after the UTC checkout date has passed. | MongoDB-backed eligibility, UTC boundary, ineligible-state preservation, repeated scheduler, and concurrent execution tests; Phase 6 final suite 14/14 |
| BUG-010 | Reviews | COMPLETED | Review eligibility and uniqueness are booking-based; only the authenticated guest of a completed, paid booking may submit, with a unique booking index preventing concurrent duplicates. | MongoDB-backed unauthenticated/ownership, validation, duplicate/concurrency, moderation, and migration-safety tests; Phase 6 final review suite 49/49 |
| BUG-011 | Listings | COMPLETED | Listing image updates now preserve prior images until the database update succeeds; failed uploads/save attempts clean up new assets where possible. | Mocked Cloudinary upload and database-failure rollback tests |
| BUG-012 | Authentication | COMPLETED | Restored local auth state is verified against the backend; invalid sessions are cleared. | Session restore tests |
| BUG-013 | Logout | COMPLETED | Protected server logout invalidates account tokens using tokenVersion. | Logout invalidation test |
| BUG-014 | Explore | COMPLETED | Server-side pagination and validated sorting are integrated with URL-backed Explore controls and amenities filtering. | Frontend query-state tests and backend listing integration tests |
| BUG-015 | Explore | COMPLETED | Explore now distinguishes API failures from empty results and offers a retry action. | Explore request error handling and frontend tests |
| BUG-016 | Profile | COMPLETED | Authenticated profile avatar upload/replacement is connected; the stored Cloudinary public ID is private and replacement cleanup follows persistence. | Profile upload, replacement, authorization, and failure tests |
| BUG-017 | Maps | NEEDS TESTING | Google Maps integration exists but credentials and synchronization are unverified. | Configured API test |
| BUG-018 | Email | NEEDS TESTING | Nodemailer configuration and actual delivery are unverified. | SMTP test |
| BUG-019 | Host/Admin | PARTIALLY COMPLETED | The admin scope is complete through Phase 7.7. Remaining host-side issues: `/host/earnings` is unbounded and returns raw paid Booking documents, including internal Stripe identifiers, while omitting listing/guest population expected by the UI; `HostReservations.jsx` uses `!b.status === 'pending'`, so the host response note is never rendered. No host code was changed in Phase 7.7. | Add a bounded, explicitly projected earnings response with the listing/guest fields the UI requires; correct and test the host-response display condition. Keep this follow-up separate from the completed admin milestones. |
| BUG-020 | Authentication | COMPLETED | Registration/login did not consistently normalize and validate email or enforce a strong minimum password length. | Auth tests and backend suite |
| BUG-021 | Authentication | COMPLETED | Token verification did not account for inactive users or token revocation. | JWT and logout tests |
| BUG-022 | Authentication | COMPLETED | Frontend restored cached user data without verifying the token against the backend. | Auth context implementation and production build |
| BUG-023 | Authorization | COMPLETED | Guest users could access the host listing endpoint. | Guest/host route tests |
| BUG-024 | Authorization | COMPLETED | Profile updates needed explicit non-mutable role handling. | Role modification test |
| BUG-025 | Logout | COMPLETED | Client logout only removed local state and left issued tokens valid. | Logout invalidation test |
| BUG-026 | Authentication | COMPLETED | Temporary session verification failures incorrectly cleared saved login state. | Network and server-failure restoration tests |
| BUG-027 | Password change | COMPLETED | Changing a password did not revoke previously issued JWTs. | Token-version and old-token rejection tests |
| BUG-028 | Booking | COMPLETED | Expired, failed, cancelled, and late-paid checkout outcomes release reservations or trigger a refund for late payment. | Signed webhook lifecycle tests |
| BUG-030 | Listings | COMPLETED | Listing create/update requests previously relied on controller parsing and Mongoose validation, allowing malformed or protected input to reach application logic. | 15 focused listing validation, authorization, and ownership tests |
| BUG-031 | Listings | COMPLETED | Listing search did not support indexed geographic radius filtering, and listings without submitted coordinates were assigned a misleading `[0,0]` location. | MongoDB-backed radius, missing-coordinate, filter-combination, and coordinate-update tests |
| BUG-032 | Images | COMPLETED | Post-commit Cloudinary deletion failures are stored as MongoDB `CloudinaryCleanupJob` documents and retried by a scheduler with a 5-minute claim lease, exponential backoff, and a 5-attempt limit. Pending jobs remain after the scheduler stops, and an expired lease can be claimed again. `server.js` starts the scheduler after database connect and awaits it on SIGTERM/SIGINT, listen failure, and unexpected disconnect. | 17 focused queue tests passed; 22 image-management tests passed; backend suite 17 suites / 354 tests passed; frontend 35 tests and production build passed on 2026-12-10. Cloudinary deletes are mocked. |
| BUG-033 | Reviews | COMPLETED | Listing average rating and review count could be stale or overwritten by concurrent review changes. Recalculation now aggregates approved reviews and uses a revision-guarded atomic update. | MongoDB-backed create, approval/rejection, empty-set, write-failure, and concurrent recalculation tests |
| BUG-034 | Reviews | COMPLETED | Admin review moderation accepted unsupported actions and used unconditional document saves, allowing conflicting state changes. Actions are now allowlisted and applied with a moderation-revision compare-and-set; approve/reject await rating recalculation. | Admin-only/self-moderation authorization, invalid action, repeated/concurrent moderation, public visibility, aggregate, and failure tests; included in Phase 6 final review suite 49/49 |
| BUG-035 | Admin API | COMPLETED | Admin list routes were unbounded and accepted weakly validated query/action inputs; user listing did not explicitly exclude all authentication fields, and successful state changes had no audit trail. | MongoDB Memory Server admin tests for role access, ID/action/filter/sort/page validation, bounded pagination, safe user projections, and user/listing/review audit records |
| BUG-036 | Admin Users | COMPLETED | Admin user management lacked safe name/email search, role/account/host/verification filters and explicit host status display; self-suspension was not blocked. | MongoDB-backed tests for literal search, combined filters, host privilege detection, verification, pagination/sorting, explicit state changes, self/admin protection, audit records, and safe projections |
| BUG-037 | Admin Listings | COMPLETED | Listing moderation had no searchable status queues or safe lifecycle transitions, and direct listing details exposed unapproved/suspended content. | MongoDB-backed admin search/filter/pagination, audit, invalid/repeated/concurrent action, public search/detail visibility, host-owner/admin access, and listing ownership/data preservation tests |
| BUG-038 | Admin Bookings/Payments | COMPLETED | Admins lacked a safe, read-only view for filtered booking and payment history, including investigation flags for inconsistent payment states. | MongoDB-backed admin/guest/host authorization, search/filter/date boundary, pagination/sorting, mixed currency/refund, safe projection, mismatch, and no-write assertions |
| BUG-039 | Admin Reviews | COMPLETED | Review moderation lacked distinct searchable queues for pending, approved, rejected, and reported reviews, with bounded pagination and safe response fields. | MongoDB-backed admin authorization, all queue filters, search, validation, pagination/sorting, safe projections, repeated/conflicting moderation, rating aggregation, and report/unreport inclusion tests |
| BUG-040 | Admin Analytics | COMPLETED | Dashboard metrics lacked bounded UTC date ranges and trends, and the legacy paid-booking total could be mistaken for platform revenue. Added a protected analytics endpoint, explicit gross paid booking value and snapshot definitions, currency-separated payment records, and a Not Tracked platform-revenue value. | MongoDB-backed admin authorization, strict date/range validation, UTC boundaries, aggregation accuracy, status snapshots, currency separation, zero-data response, and sensitive-data exclusion tests; frontend tests and production build |

## Security Issues

| ID | Area | Status | Description |
|---|---|---|---|
| SEC-001 | Environment | COMPLETED | Required secrets and JWT configuration are startup-validated by Phase 1. |
| SEC-002 | Validation | PARTIALLY COMPLETED | Listing create/update routes now validate and normalize inputs explicitly; other route bodies still rely on Mongoose validation or controller checks. |
| SEC-003 | CORS | NEEDS TESTING | CORS only allows one exact origin and should support verified environment origins. |
| SEC-004 | Rate limiting | PARTIALLY COMPLETED | One global limiter is used rather than endpoint-specific auth/payment limits. |
| SEC-005 | Tokens | PARTIALLY COMPLETED | Token-version logout invalidates all sessions per account; browser storage remains localStorage and logout cannot revoke tokens if the server is unreachable. |
| SEC-006 | XSS | NEEDS TESTING | Legacy xss-clean sanitization is not sufficient without route/content testing. |
| SEC-007 | Stripe | COMPLETED | Payment verification requires the authenticated booking owner and its stored Checkout Session ID; frontend status is not authoritative. |
| SEC-008 | Stripe | PARTIALLY COMPLETED | Local signed webhook tests validate signature handling and event state; live Stripe Dashboard/credential operation remains untested. |
| SEC-009 | Admin API | COMPLETED | All admin routes retain `protect` and `isAdmin`; list inputs are bounded/allowlisted, user and listing outputs use safe projections, and successful user/listing/review state changes commit atomically with audit records without request secrets. |

## Known Defects With Limited Evidence

- Production startup with deployment MongoDB and live Stripe settings has not been reverified during Phase 4.
- Stripe Checkout, refund execution, and production webhook delivery were not exercised against a live Stripe account; automated tests mock Stripe API calls.
- Live Stripe test-mode verification is still required to confirm deployment credentials, Checkout, refunds, and webhook delivery.
- Seed scripts include sample credentials and should not be used in production.
- The project README is present, but production deployment instructions are incomplete.
- There may be duplicate or stale files in nested backup directories; those are outside the audited project pair.
- BUG-032 still has residual orphan cases: a job is deleted after 5 failed attempts and only logged; listing and profile controllers do not await `enqueue`, so a crash before the insert finishes can drop the job; failed deletes during pre-commit upload rollback are logged and not queued. Concurrent workers are protected by an active lease, and an expired lease can be recovered; simultaneous `updateMany` claims are not covered by tests. No live Cloudinary account was exercised.
