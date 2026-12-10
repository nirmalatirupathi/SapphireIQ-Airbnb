# SapphireIQ Stays Feature Status

Statuses use:
- **COMPLETED**: implemented and verified by source inspection or successful baseline validation
- **PARTIALLY COMPLETED**: implementation exists but is incomplete or unverified
- **NOT IMPLEMENTED**: no relevant implementation found
- **BROKEN**: implementation exists but baseline evidence shows a functional defect
- **NEEDS TESTING**: implementation exists and requires executable verification

## Core Architecture

| Feature | Status | Evidence |
|---|---|---|
| React/Vite frontend | COMPLETED | Frontend production build passes |
| Express/Mongoose backend | COMPLETED | Server structure and routes are present |
| MongoDB models | PARTIALLY COMPLETED | Booking date, reservation, and concurrency flows have isolated MongoDB integration coverage; other entities remain unverified |
| Central error handling | COMPLETED | `errorHandler.js` present; production stack traces suppressed |
| Environment configuration examples | COMPLETED | `.env.example` uses safe placeholders; real `.env` was preserved |
| Application/startup separation | COMPLETED | `app.js` is importable; `server.js` owns connection/listening |
| Health endpoint | COMPLETED | `/health` is covered by Supertest |
| Readiness endpoint | COMPLETED | `/ready` reports Mongoose connection state and 503 when disconnected |
| Jest/Supertest configuration | COMPLETED | 15 suites and 315 tests execute successfully |

## Authentication

| Feature | Status |
|---|---|
| Registration | COMPLETED |
| Login | COMPLETED |
| JWT middleware | COMPLETED |
| Password hashing | COMPLETED |
| Current profile | COMPLETED |
| Profile update | COMPLETED |
| Password change | COMPLETED |
| Guest/host/admin roles | COMPLETED |
| Host activation | PARTIALLY COMPLETED |
| Logout | COMPLETED |
| Suspended account enforcement | COMPLETED |
| Inactive/deleted account enforcement | COMPLETED |
| JWT logout invalidation | COMPLETED (invalidates all sessions for account) |
| Frontend session revalidation | COMPLETED (invalid sessions cleared; temporary failures preserve cached session) |

## Listings and Search

| Feature | Status |
|---|---|
| Listing create | COMPLETED (strict validation and isolated integration coverage; Cloudinary mocked) |
| Listing edit | COMPLETED (strict partial-update validation, coordinates, protected fields, and ownership verified by integration tests) |
| Listing delete | COMPLETED (host ownership and admin permission verified by integration tests) |
| Listing detail | COMPLETED (public requests require approved, available, non-suspended listings; authorized owners and admins can view hidden listings) |
| Listing create validation | COMPLETED (strict required-field, string, numeric, amenity, coordinate, and unexpected-field validation; Cloudinary mocked in tests) |
| Listing coordinate updates | COMPLETED (validated `lat`/`lng` pairs and geographic ranges) |
| Geospatial listing search | COMPLETED (indexed GeoJSON `2dsphere` radius search; optional `lat`/`lng` and `radiusKm`, combined with existing filters) |
| Missing-coordinate listings | COMPLETED (remain available to ordinary searches; excluded from radius searches) |
| Destination search | PARTIALLY COMPLETED |
| Property type filter | PARTIALLY COMPLETED |
| Price filters | PARTIALLY COMPLETED |
| Guest/capacity filter | PARTIALLY COMPLETED |
| Bedrooms/bathrooms filters | PARTIALLY COMPLETED |
| Amenities filter API | COMPLETED (`$all` matching for selected amenities) |
| Explore amenities filter UI | COMPLETED (multi-select filters serialize as an API array and persist in URL state) |
| Rating filter | PARTIALLY COMPLETED |
| Sorting API | COMPLETED (allowlisted newest, price ascending/descending, and average-rating sorts; stable `_id` tie-breaker) |
| Pagination API | COMPLETED (default 12, maximum 50; reports total count, page count, current page, and result count) |
| Explore sorting and pagination UI | COMPLETED (URL-backed filters/sort/page, previous/next controls, loading, error/retry, and empty states) |
| Listing approval workflow | COMPLETED (admin-only explicit approve/reject/suspend/reactivate transitions with conditional updates, audit reasons, and conflict handling) |

## Booking

| Feature | Status |
|---|---|
| Server booking creation | COMPLETED (isolated MongoDB integration tests) |
| Server-calculated totals | COMPLETED (verified against listing data) |
| Check-in/check-out validation | COMPLETED (strict date-only UTC validation) |
| Past-date validation | COMPLETED |
| Guest capacity validation | COMPLETED (positive whole number and listing capacity) |
| Overlap prevention | COMPLETED (legacy booking check plus reservation records) |
| Double-booking concurrency protection | COMPLETED (unique listing-night index and concurrent test) |
| Availability endpoint | COMPLETED |
| My Trips | COMPLETED (authenticated ownership query integration test) |
| Booking detail | NEEDS TESTING |
| Guest cancellation | COMPLETED (releases reserved nights) |
| Booking status separation | COMPLETED (host actions are pending-only; payment lifecycle transitions are separately guarded) |
| Completed stay transition | COMPLETED (atomic scheduled transition for confirmed, paid bookings after the UTC checkout day has passed) |

## Stripe and Payments

| Feature | Status |
|---|---|
| Stripe Checkout creation | COMPLETED (isolated MongoDB integration coverage; Stripe API mocked) |
| Server-side price calculation | COMPLETED (booking integration tests) |
| Raw webhook body handling | COMPLETED (original body is signature-verified) |
| Webhook signature verification | COMPLETED (Stripe SDK signed-payload tests; live endpoint not tested) |
| Checkout success update | COMPLETED (verified event integration tests) |
| Payment failure, cancellation, and expiration | COMPLETED (signed event integration tests release reservations) |
| Payment verification endpoint | COMPLETED (authenticated booking ownership and stored session binding) |
| Frontend confirmation state | COMPLETED (displays backend-confirmed paid, pending, failure, expiry, cancellation, and refund states) |
| Refund execution | COMPLETED (idempotent refund requests and refund webhook confirmation; Stripe API mocked) |
| Cancellation/webhook race handling | COMPLETED (atomic cancellation state and shared refund idempotency key) |
| Stripe environment bootstrap | COMPLETED (dotenv is loaded before app and server dependencies; incomplete or malformed config leaves Stripe disabled) |
| Card detail storage | COMPLETED (not implemented, correctly avoided) |

## Images

| Feature | Status |
|---|---|
| Listing image upload | COMPLETED (Cloudinary mocked; image validation and cleanup tested) |
| Multiple listing images | COMPLETED (max 10; existing images preserved on add) |
| Image type/size validation | COMPLETED (extension, MIME, content signature, and 10 MiB size limits) |
| Listing image deletion | COMPLETED (explicit stored-image selection; deletion follows database commit; host/admin access tested) |
| Profile image upload | COMPLETED (authenticated self-only upload and replacement; private Cloudinary public ID) |
| Image optimization delivery | NEEDS TESTING |

## Maps

| Feature | Status |
|---|---|
| Coordinates in listing model | COMPLETED |
| Google Map React component | NEEDS TESTING |
| Map and listing synchronization | NEEDS TESTING |
| Configurable API key | PARTIALLY COMPLETED |

## Reviews

| Feature | Status |
|---|---|
| Eligible completed-stay review | COMPLETED (authenticated booking owner; booking must be completed and paid) |
| 1-5 rating validation | COMPLETED (finite numeric values, strict malformed-input rejection) |
| Written comment | COMPLETED (trimmed, non-empty, maximum 1,000 characters) |
| Duplicate prevention | COMPLETED (one review per booking; MongoDB unique partial index and HTTP 409 conflict) |
| Booking/listing association validation | COMPLETED (optional listing assertion must match the booking; review listing is derived from booking) |
| Review booking index migration | COMPLETED (preflight conflict checks; safe stop; no review deletion; manual migration procedure documented) |
| Average rating recalculation | COMPLETED (MongoDB aggregation over approved reviews; revision-guarded atomic listing update; empty results reset to zero) |
| Review moderation | COMPLETED (admin-only; validates approve/reject/report/unreport; conditional state updates; approve/reject await rating recalculation) |

## Host Features

| Feature | Status |
|---|---|
| Host dashboard | NEEDS TESTING |
| Create listing | NEEDS TESTING |
| Edit owned listing | PARTIALLY COMPLETED |
| Delete owned listing | PARTIALLY COMPLETED |
| Host reservation list | COMPLETED (isolated integration test) |
| Accept/reject reservation | COMPLETED (pending-state checks and rejection release test) |
| Earnings | NEEDS TESTING |
| Host private data protection | PARTIALLY COMPLETED |

## Admin Features

| Feature | Status |
|---|---|
| Admin dashboard stats | COMPLETED (legacy totals retained and correctly labeled; date-range analytics and trends added) |
| Admin analytics API | COMPLETED (admin-protected UTC date ranges, maximum 366 days, daily/weekly/monthly buckets, bounded creation cohorts, status snapshots, and currency-separated payment records) |
| User management | COMPLETED (name/email search, role/account-status filters, bounded pagination, allowlisted sorting, safe projection, and success/error feedback) |
| Host management | COMPLETED (read-only host privilege detection via `role` or `isHost`, plus verification display/filter; no approval workflow) |
| User suspend/reactivate | COMPLETED (explicit audited actions; admins cannot suspend themselves or privileged admin accounts; role/host/verification/active state remain unchanged) |
| Listing management | COMPLETED (searchable pending/approved/suspended admin queues, bounded pagination, allowlisted sorting, host/status display, moderation reasons, and audited explicit actions) |
| Booking management | COMPLETED (admin-only search, status/date/guest/listing filters, bounded pagination, allowlisted sorting, safe projections, and read-only UI) |
| Payment oversight | COMPLETED (admin-only payment-history API/UI, status/currency/date/search filters, bounded pagination, safe projections, and booking/payment mismatch flags; no mutation controls) |
| Review moderation | COMPLETED (admin-only approve/reject/report actions, audit records, conditional state updates, and Phase 6 rating recalculation behavior) |
| Admin review moderation queue | COMPLETED (pending/approved/rejected/reported filters, search, safe projections, bounded pagination, and allowlisted sorting; rejection classification uses moderation audit history) |
| Admin list pagination and sorting | COMPLETED (default 25, max 100, page max 10,000, allowlisted fields, stable ID tie-break, metadata headers) |
| Admin action audit log | COMPLETED (actor, action, entity, timestamp, optional bounded reason; successful user/listing/review state changes and audit entries commit atomically) |
| Revenue overview | COMPLETED (gross paid booking value is explicitly labeled and separated from platform revenue; platform revenue is not tracked) |

## Wishlist

| Feature | Status |
|---|---|
| Add/remove listing | NEEDS TESTING |
| Check wishlist status | NEEDS TESTING |
| Wishlist page | NEEDS TESTING |

## UI and Security

| Feature | Status |
|---|---|
| Responsive frontend | PARTIALLY COMPLETED (admin dashboard checked at 390, 768, and 1,365 pixel viewport widths with no horizontal document overflow; other pages still need responsive verification) |
| Loading skeletons | PARTIALLY COMPLETED |
| Empty and error states | COMPLETED for Explore listing searches and admin dashboard (dashboard loading, empty, API-error, and retry states were browser-checked; no React component test suite exists) |
| Toast notifications | PARTIALLY COMPLETED |
| CORS | NEEDS TESTING |
| Helmet | COMPLETED |
| Global rate limiting | PARTIALLY COMPLETED |
| Mongo sanitization | COMPLETED |
| XSS protection | NEEDS TESTING |
| Centralized error handling | COMPLETED |
| Input validation | PARTIALLY COMPLETED (listing create/update routes are explicitly validated; other route bodies remain) |

## Testing and Deployment

| Feature | Status |
|---|---|
| Frontend build | COMPLETED |
| Backend test suite | COMPLETED (15 suites, 315 tests passing after Phase 7.7) |
| Frontend test suite | COMPLETED (21 Node.js session-restore, confirmation-state, Explore query-state, listing-form, and admin analytics helper tests; no component suite) |
| MongoDB integration test | PARTIALLY COMPLETED (booking/payment/listing geospatial flows use isolated MongoDB Memory Server; auth and readiness tests include mocks) |
| Stripe integration test | PARTIALLY COMPLETED (bootstrap/configuration and signed webhook tests; API calls mocked; no live Stripe account exercised) |
| Cloudinary integration test | NEEDS TESTING (provider calls mocked; no real Cloudinary account exercised) |
| Production build verification | COMPLETED (Vite transformed 1,677 modules after Phase 7.7) |
| Deployment guide | PARTIALLY COMPLETED |
