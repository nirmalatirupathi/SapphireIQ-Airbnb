# SapphireIQ Stays Implementation Roadmap

## Phase Strategy

Implementation will proceed in small phases. The roadmap is ordered to establish verified backend safety before extending frontend behavior or integrations.

## Phase 1: Stabilize Test and Runtime Foundation

Status: COMPLETED

- [x] Added a Jest test environment and test setup.
- [x] Separated app construction from process listening so Supertest can import the Express app.
- [x] Made database connection behavior explicit and changed startup to await MongoDB.
- [x] Added environment variable startup validation.
- [x] Added health/readiness endpoints and MongoDB readiness reporting.
- [x] Added graceful shutdown and unexpected database-disconnection handling.

## Phase 2: Authentication and Authorization Hardening

Status: COMPLETED

- [x] Validate registration/login email and password input; normalize email.
- [x] Validate `/auth/profile` on frontend startup; clear invalid sessions and preserve cached sessions on temporary connection failures.
- [x] Prevent admin role assignment through registration/profile updates.
- [x] Add protected logout with token-version invalidation.
- [x] Increment token version after successful password changes and require reauthentication.
- [x] Enforce an eight-character minimum for new and changed passwords.
- [x] Reject invalid, expired, deleted-user, suspended, inactive, and revoked tokens.
- [x] Enforce host/admin route roles and host listing ownership.
- [x] Add Jest/Supertest tests for auth and authorization behavior.

Logout invalidates all existing sessions for that account by incrementing `tokenVersion`; a per-session token denylist was not added.

## Phase 3: Booking Concurrency and Date Safety

Status: COMPLETED

- [x] Reject past or invalid dates and invalid guest counts.
- [x] Normalize date-only booking inputs and stored nights to UTC.
- [x] Calculate nights and prices from server-side listing data.
- [x] Prevent concurrent overlaps with per-listing/per-night reservation records.
- [x] Enforce a unique listing-night index and wait for its creation before listening.
- [x] Validate host reservation actions and release holds on rejection/cancellation.
- [x] Add the public availability endpoint and My Trips/host reservation integration tests.

Booking workflow integration tests use MongoDB Memory Server and isolated test records. Phase 4 releases holds for failed and expired checkout outcomes; automated stay completion is implemented in Phase 6, Milestone 6.1.

## Phase 4: Stripe Lifecycle

Status: COMPLETED

- [x] Bind payment verification to the stored session ID, authenticated booking owner, and Stripe session metadata.
- [x] Treat verified Stripe webhooks as the only source of paid booking confirmation.
- [x] Refund paid cancellations when a payment intent exists; keep failed refunds retryable and pending refunds explicit.
- [x] Handle Checkout expiration, async success/failure, payment-intent failure/cancellation, and charge refunds.
- [x] Deduplicate webhook event processing and protect payment/refund updates with database and Stripe idempotency keys.
- [x] Serialize cancellation and paid-webhook transitions to prevent a late payment from reviving a cancelled booking.
- [x] Load dotenv before application dependencies so Stripe configuration sees startup environment values.
- [x] Keep the Stripe client disabled when required credentials are missing or malformed.
- [x] Document safe Stripe webhook setup and test signed webhook behavior.

Verification: backend 9 suites / 78 tests passed; frontend production build passed (1,671 modules transformed). Payment and booking lifecycle tests use isolated MongoDB Memory Server with real Mongoose models. Stripe API calls are mocked; webhook signatures are generated and validated locally with the Stripe SDK. No live Stripe account or production credentials were used.

## Phase 5: Listings, Search, and Images

Status: COMPLETED

- [x] Add strict server-side validation for listing creation and updates (Milestone 5.1).
- [x] Store optional listing coordinates as GeoJSON `Point` values in `[longitude, latitude]` order.
- [x] Validate and persist listing coordinates through the existing `lat`/`lng` API contract.
- [x] Add indexed geographic search by coordinates and radius, combined with existing listing filters (Milestone 5.2).
- [x] Keep listings without coordinates available to ordinary searches and omit them from radius searches.
- [x] Preserve existing listing images on edit, add new images, and remove only selected stored assets after a successful database update (Milestone 5.3).
- [x] Add authenticated profile image upload and replacement using a private stored Cloudinary public ID.
- [x] Validate file extension, declared MIME type, file signature, size, and listing image count.
- [x] Add validated server-side pagination and allowlisted, stable sorting to listing search (Milestone 5.4).
- [x] Add Explore sort selection, page navigation, filter preservation, loading, empty, and error states.
- [x] Add Explore amenity filters using the existing listing amenities API.
- [x] Verify listing create/edit/delete, image cleanup ordering, geospatial/ordinary search, pagination/sorting, and profile-image authorization integrations (Milestone 5.5).

Milestone 5.1 verification: 15 focused listing tests passed; the complete backend suite passed (10 suites / 93 tests); frontend tests passed (8 tests); and the production build completed (1,671 modules transformed). Listing API tests use MongoDB Memory Server and mock Cloudinary upload calls. At Milestone 5.1 close, later search and image lifecycle work remained; subsequent Milestone 5.2 and 5.3 progress is recorded below.

Milestone 5.2 verification: 43 focused listing tests passed; the complete backend suite passed (10 suites / 121 tests); frontend tests passed (8 tests); and the production build completed (1,671 modules transformed). Geospatial tests use MongoDB Memory Server and a real `2dsphere` index. The listing search API accepts `lat`, `lng`, and optional `radiusKm` (default 25 km, maximum 500 km). Legacy listings previously saved with the old fallback `[0,0]` cannot be distinguished from intentional coordinates without external data review; they remain valid indexed points.

Milestone 5.3 verification: 65 focused listing/image tests passed across the listing validation and image-management suites; the complete backend suite passed (11 suites / 143 tests); frontend tests passed (8 tests); and the production build completed (1,671 modules transformed). Cloudinary calls are mocked. Upload/persistence failures preserve prior database references and clean up newly uploaded assets where possible. Failed post-commit Cloudinary deletions are logged and signaled with `X-Cloudinary-Cleanup-Pending`; a durable retry queue is not implemented.

Milestone 5.4 verification: listing pagination/sorting tests passed alongside the full backend suite (11 suites / 165 tests); frontend tests passed (15 tests); and the production build completed. The listings endpoint defaults to page 1 and 12 results, accepts up to 50 results and page 1,000,000, and reports total matches, total pages, current page, and result count. Sorting is allowlisted (newest, price ascending/descending, and highest rated) with `_id` tie-breakers. Explore stores active filters, sort, and page in the URL and reports loading, API errors, and empty results.

Milestone 5.5 verification: focused listing and image-management suites passed (2 suites / 87 tests); the complete backend suite passed (11 suites / 165 tests); frontend tests passed (18 tests); and the production build passed (1,674 modules transformed). Integration work fixed stale state updates in Google Places listing creation and ensured the image-remove control does not submit the form. Explore now exposes amenities and serializes selected amenities as an array for the existing `$all` search filter. Phase 5 is complete; Cloudinary and live deployment behavior remain subject to manual verification.

## Phase 6: Reviews and Booking Completion

Status: COMPLETED (Milestones 6.1–6.5 completed)

- [x] Define and implement the automated booking completion transition.
- [x] Bind review eligibility and duplicate prevention to a completed, paid booking ID (Milestone 6.2).
- [x] Recalculate approved-review rating fields using database aggregation and a per-listing compare-and-set (Milestone 6.3).
- [x] Apply existing admin approval/rejection changes with conditional updates and recalculate listing averages (Milestone 6.4).
- [x] Complete booking, review, and moderation authorization/validation regression tests (Milestone 6.5).

Milestone 6.1 verification: the reusable completion service atomically transitions only `confirmed` bookings with `paymentStatus: paid` whose checkout date is before the current UTC day. A built-in one-minute timeout scheduler runs after MongoDB connection and required index creation; it is stopped and awaited during graceful shutdown. Focused completion tests passed (1 suite / 13 tests); the full backend suite passed (12 suites / 180 tests); frontend tests passed (18 tests); and the production build passed (1,674 modules transformed). Scheduler tests use injected timers, and database tests use MongoDB Memory Server. No scheduling dependency was added.

Milestone 6.2 verification: review creation now requires the authenticated owner of a completed, paid booking, validates the booking/listing IDs and review body, and permits one review per booking. A unique partial MongoDB index enforces booking-reference uniqueness atomically; duplicate submissions return HTTP 409. The index migration checks duplicate and malformed booking references before changing indexes, preserves documents without booking references, creates the new index before dropping only the old unique `{ listing, guest }` index, and stops without deleting data when conflicts exist. Focused review tests passed (1 suite / 36 tests); the full backend suite passed (13 suites / 216 tests). No frontend files changed, so frontend tests/build were not rerun for this milestone. MongoDB Memory Server was used; no live database migration was performed.

Milestone 6.3 verification: listing average and count now come from a MongoDB aggregation over approved reviews. A hidden per-listing revision and conditional atomic update prevent an older concurrent calculation from overwriting a newer one. Review creation and the existing admin approve/reject operation await recalculation and return an error if it fails; no review deletion endpoint exists. Focused review tests passed (1 suite / 41 tests), focused listing tests passed (1 suite / 65 tests), and the complete backend suite passed (13 suites / 221 tests). Tests use MongoDB Memory Server; no live MongoDB was used. No frontend files changed.

Milestone 6.4 verification: the existing admin review route now validates moderation actions and review IDs, applies state changes with a moderation-revision compare-and-set, and recalculates aggregates for approve/reject before responding. Public review queries and listing aggregates include only `isApproved: true` reviews. Focused review/admin integration tests passed (1 suite / 48 tests); the complete backend suite passed (13 suites / 228 tests). Tests use MongoDB Memory Server; no live database was used. No frontend files changed.

Milestone 6.5 verification: booking completion tests passed (1 suite / 14 tests), review/authorization/moderation tests passed (1 suite / 49 tests), and the complete backend suite passed (13 suites / 230 tests). Frontend tests passed (18 tests) and the production build passed (1,674 modules transformed). Tests use isolated MongoDB Memory Server instances where applicable. No live MongoDB, Stripe, Cloudinary, or deployment verification was performed.

## Phase 7: Admin Dashboard, Platform Management and Operational Controls

Status: COMPLETED (Milestones 7.1–7.7 completed; Phase 8 remains pending)

- [x] **7.1 – Admin API Safety and Shared List Contracts:** validate admin list filters, IDs, actions, pagination, and sorting; bound result sets; use safe user projections; preserve array response bodies with pagination headers; record state-changing user, listing, and review actions in `AdminAuditLog`; retain `protect` and `isAdmin` on every admin route.
- [x] **7.2 – User and Host Management:** add name/email search, role/account-status/host-privilege/verification filters, bounded paging and sorting, read-only host/verification status display, and explicit audited suspend/reactivate actions. Admins cannot suspend themselves or other admins; role, host privilege, verification, and active state are not modified. No host application/approval workflow was added.
- [x] **7.3 – Listing Review and Lifecycle Controls:** add searchable/filterable admin listing queues with bounded pagination and sorting; use explicit conditional approve/reject/suspend/reactivate transitions and audit reasons; hide pending, rejected, suspended, and unavailable listings from public search/detail while retaining authorized owner and admin access.
- [x] **7.4 – Booking and Payment Oversight:** add protected, read-only booking and payment history APIs with validated search/filters, UTC date ranges, bounded pagination, allowlisted sorting, safe projections, and payment/booking status mismatch flags. No payment or booking mutation controls are provided.
- [x] **7.5 – Review Moderation Operations:** add pending/approved/rejected/reported queues with search, safe projections, bounded pagination, and allowlisted sorting; reuse conditional moderation and Phase 6 rating recalculation.
- [x] **7.6 – Dashboard Statistics and Analytics:** add protected UTC date-bounded metrics and daily/weekly/monthly trends for users, hosts, listings, bookings, payments, and reviews; separate gross paid booking value from platform revenue, which remains explicitly not tracked.
- [x] **7.7 – Admin Module Final Verification and Quality Audit:** verify admin authorization and projections, make administrative state changes and their audit records transactional, add bounded-query indexes and an additive index migration, correct backend test infrastructure for transaction coverage, and document remaining BUG-019 host-side work.

Milestone 7.1 verification: focused admin/auth/review tests passed (3 suites / 104 tests); the complete backend suite passed (14 suites / 261 tests); frontend tests passed (18 tests); and the production build passed (1,675 modules transformed). Admin list endpoints default to page 1 with 25 records, accept a maximum of 100 records per page and page 10,000, and return pagination metadata in `X-Page`, `X-Limit`, `X-Total-Count`, and `X-Total-Pages` headers while preserving the existing JSON array response body. Those headers are exposed through CORS for the admin UI. Admin mutations accept explicit actions; the user suspend endpoint still supports its prior no-body toggle for older clients. Audit records are written for actual state changes only. MongoDB tests use MongoDB Memory Server; no live deployment database was accessed.

Milestone 7.2 verification: focused admin tests passed (1 suite / 40 tests); the complete backend suite passed (14 suites / 270 tests); frontend tests passed (18 tests); and the production build passed (1,675 modules transformed). User search is a literal, escaped substring match over name/email with a 100-character limit. Host filtering recognizes either `role: 'host'` or `isHost: true`; verification and account status are read-only filters. Suspension state updates retain the Phase 7.1 audit behavior and do not alter roles, host privileges, verification, token versions, or `isActive`. MongoDB integration tests use MongoDB Memory Server; no live database was accessed.

Milestone 7.3 verification: focused admin/listing tests passed (2 suites / 111 tests); the related admin/listing/Stripe-disabled regression selection passed (3 suites / 115 tests); the complete backend suite passed (14 suites / 276 tests); frontend tests passed (18 tests); and the production build passed (1,675 modules transformed). Admin listing search covers title, city, and host name/email. Moderation uses compare-and-set state updates, records successful actions/reasons in `AdminAuditLog`, and returns conflicts for invalid transitions. Public detail visibility follows public search eligibility; authenticated listing owners and admins retain access to hidden listings. MongoDB tests use MongoDB Memory Server; no live database or deployment verification was performed.

Milestone 7.4 verification: focused admin/payment tests passed (2 suites / 81 tests); the complete backend suite passed (14 suites / 293 tests); frontend tests passed (18 tests); and the production build passed (1,676 modules transformed). Booking and payment data is served through protected read-only APIs with safe projections and bounded pagination. Booking date filters use inclusive UTC calendar dates; payment history flags records whose normalized payment status differs from the related booking's current payment status. Tests use MongoDB Memory Server and verify records are unchanged after reads. No live MongoDB, Stripe, or deployment verification was performed.

Milestone 7.5 verification: focused admin/review tests passed (2 suites / 115 tests); the complete backend suite passed (14 suites / 299 tests); frontend tests passed (18 tests); and the production build passed (1,676 modules transformed). The review queue supports pending, approved, rejected, reported, and all filters, literal search, safe projections, and bounded sortable pages. Rejected state is inferred from existing `AdminAuditLog` reject records because the review model has no dedicated rejected state. Existing conditional moderation and approved-review rating recalculation behavior remain in place. Tests use MongoDB Memory Server; no live database or deployment verification was performed.

Milestone 7.6 verification: focused analytics tests passed (3 tests); the complete admin integration test file passed (1 suite / 76 tests); the complete backend suite passed (14 suites / 310 tests); frontend tests passed (21 tests); and the production build passed (1,677 modules transformed). `GET /api/admin/stats` remains unchanged. The new protected `GET /api/admin/analytics` validates UTC date ranges, defaults to 30 days, caps ranges at 366 days, and supports daily, weekly, and monthly buckets. Payment records are reported as current status/amount snapshots by currency for records created in the selected range—not as payment or refund events. Gross paid booking value covers bookings created in the range that are currently marked paid. Platform revenue is returned as not tracked; no payment lifecycle fields or migration were added. MongoDB Memory Server was used by the integration tests; no live MongoDB, Stripe, Cloudinary, or deployment verification was performed.

Milestone 7.7 verification: focused admin/index tests passed (2 suites / 81 tests); focused review transaction tests passed (1 suite / 50 tests); and the complete backend suite passed (15 suites / 315 tests). Frontend tests passed (21 tests) and the production build passed (1,677 modules transformed). Browser checks exercised populated, empty, loading, and simulated API-error/retry dashboard states at requested viewport widths of 390, 768, and 1,365 pixels; no horizontal document overflow was observed. Administrative user, listing, and review state changes now share a MongoDB transaction with their audit entries. Admin listing results use an allowlisted response projection. Additive indexes and an idempotent migration were added for analytics creation-date queries and review-queue audit lookups; the migration was not run against a live database. No representative production dataset, query plans, live MongoDB, Stripe, Cloudinary, or deployment environment was tested. BUG-019 remains partially completed only for the documented host-side follow-ups; Phase 8 was not started.

## Phase 8: Frontend Completion

Status: PENDING
- [x] Replace silent Explore/API errors with visible empty/error states (Explore listing search).
- [x] Add Explore sort, amenities, and pagination controls (Phase 5).
- Add date constraints.
- [x] Verify confirmation state against backend payment/booking state.
- Add protected confirmation handling.
- Improve loading, success, and form error states.
- Complete profile, wishlist, host, and admin UI behaviors.
- Verify responsive layouts at desktop, tablet, and mobile breakpoints.

## Phase 9: Security Review

Status: PENDING

- Apply route-level validation and sanitization.
- Restrict CORS to tested environment origins.
- Add scoped rate limits for authentication and payment endpoints.
- Configure JWT and secret startup requirements.
- Review error output and remove sensitive stack details in production.
- Review Stripe, Cloudinary, and SMTP credentials handling.
- Ensure `.env` files remain untracked.

## Phase 10: Automated and Integration Testing

Status: PENDING

- Add backend unit and integration tests for auth, listings, bookings, payments, reviews, wishlists, host, and admin.
- Add frontend build and route/component tests.
- Test overlapping bookings, especially concurrent requests.
- Test MongoDB integration in an isolated test environment.
- Test Stripe webhook events with signatures.
- Test Cloudinary uploads only when credentials are configured.

## Phase 11: Performance and Deployment

Status: PENDING

- Review database indexes and query projections.
- Add server-side pagination to every list endpoint.
- Lazy-load frontend routes where useful.
- Build and verify production frontend output.
- Create Render/Netlify or Vercel deployment instructions.
- Create MongoDB Atlas, Stripe, Cloudinary, SMTP, and Maps setup documentation.
- Add production CORS and environment configuration.

## Major Dependency Decisions

No major dependency addition is recommended yet. Existing dependencies already cover the core stack. Any implementation decision should first be confirmed by tests and should avoid adding duplicate packages for HTTP, validation, or payment functionality.
