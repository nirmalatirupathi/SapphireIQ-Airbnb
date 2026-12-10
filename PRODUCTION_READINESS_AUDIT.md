# SapphireIQ Stays — Production Readiness Audit

**Project root:** `C:\Users\Nirmala\Desktop\shaphhire_iq_backup\ai_agent_platform`
**Audit date:** 2026-12-08
**BUG-032 verification:** 2026-12-10. The saved MongoDB cleanup queue was inspected and retested. Application code was not changed in that pass. No `.env` files were read or modified, no credentials were exposed, no live Cloudinary calls were made, and nothing was deployed.
**Mode:** Read-only inspection, plus the 2026-12-10 queue verification above. No `.env` files read/modified, no credentials exposed, no deployment performed.

## 1. Existing Completed Functionality

### Backend (Node.js / Express / Mongoose)
- Application/startup separation: `app.js` is importable without connecting to MongoDB; `server.js` owns DB connection and listening.
- Environment validation at startup via `config/env.js` (`validateEnvironment()`): requires `MONGODB_URI`, `JWT_SECRET` (production), and Stripe settings only when `STRIPE_ENABLED=true`. Rejects placeholder/invalid values.
- Health endpoint `GET /health` returns `{ status: 'ok', service: 'sapphireiq-stays-server' }`.
- Readiness endpoint `GET /ready` reports Mongoose connection state (HTTP 200 ready / 503 not ready).
- Centralized error handler (`middleware/errorHandler.js`) masks stack traces in production and normalizes CastError/ValidationError/JWT/duplicate-key errors.
- Rate limiting (global, 300 requests / 15 min), Helmet security headers, CORS (single configured origin with credentials), `express-mongo-sanitize`, `xss-clean`.
- Graceful shutdown on SIGTERM/SIGINT: stops the booking-completion scheduler and the Cloudinary cleanup scheduler (awaits an in-flight run), closes the HTTP server, then disconnects Mongoose. Both schedulers are also stopped on listen failure and on an unexpected MongoDB disconnect.
- MongoDB connection with `serverSelectionTimeoutMS: 15000`.
- Index migrations: `scripts/migrateReviewBookingIndex.js` (safe review unique index migration with conflict preflight) and `scripts/migrateAdminQueryIndexes.js` (idempotent bounded analytics indexes).
- Booking completion scheduler (`services/bookingCompletionScheduler.js`, `services/bookingCompletionService.js`): transitions confirmed+paid bookings to completed after UTC checkout date, runs every 60s, concurrency-guarded.

### Authentication & Authorization
- JWT auth (`middleware/auth.js`): Bearer token or cookie, verifies signature, checks user active/suspended status and tokenVersion (logout invalidation).
- Role-based middleware (`middleware/role.js`): `authorize(...)`, `isHost`, `isAdmin`.
- Registration/login with email validation, >=8 char password, bcrypt hashing, tokenVersion generation.
- Profile CRUD, password change (increments tokenVersion), host activation, logout (increments tokenVersion).
- Safe user projection (`toSafeObject`) excludes password, reset tokens, avatarPublicId.

### Listings & Search
- Strict listing create/update validation (`middleware/listingValidation.js`): required fields, string/numeric rules, currency allowlist, image requirements, coordinate validation, unexpected-field rejection.
- Image upload via Multer (memory storage, MIME + file-signature validation, 10 MB limit).
- Cloudinary integration for listing images (create/update with retained-image support, max 10) and profile images (replace with cleanup of previous).
- Persistent Cloudinary cleanup queue (BUG-032, verified 2026-12-10): `models/CloudinaryCleanupJob.js` stores `publicId`, attempt count, `nextRetryAt`, last error, and a claim lease. `services/cloudinaryCleanupQueue.js` enqueues post-commit failures, claims due jobs for 5 minutes, retries with exponential backoff from 1 second, and removes a job after success or 5 failures. Listing image removal/deletion and profile replacement call `enqueue` when the provider delete fails after the database write. `server.js` starts the scheduler after MongoDB connect and stops it during shutdown. Schema indexes on `{ nextRetryAt, claimedUntil }` and `publicId` are declared and built by Mongoose on connect (`autoIndex` is unchanged). `startServer` does not call `CloudinaryCleanupJob.createIndexes()` explicitly.
- Geospatial `2dsphere` radius search, pagination (default 12, max 50), sorting, filtering by city/property type/price/guests/bedrooms/bathrooms/amenities/rating.
- Public listing detail visibility rules (approved/available/non-suspended; owners and admins can view hidden).

### Bookings & Payments (Stripe)
- Server-calculated booking totals at minor-unit precision; client-submitted prices are not authoritative.
- Stripe Checkout session creation with idempotency key `booking-checkout-{bookingId}`.
- Stripe webhook signature verification using raw request body; idempotency via `StripeWebhookEvent` model (received -> processing -> processed/failed, lease-based retry).
- Payment verification endpoint binds session to authenticated booking owner; validates metadata, amount, currency.
- Webhook lifecycle: `checkout.session.completed`, `async_payment_succeeded`, `async_payment_failed`, `expired`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`.
- Idempotent refunds with shared idempotency key; cancellation/refund race handling; late-payment refund.
- Booking/cancellation compensation: on Stripe failure, booking is cancelled and reserved nights released.
- Multi-currency storage on Listing/Booking/Payment models (INR, USD, EUR, GBP, AED, CAD, AUD; default USD for legacy).
- Unsupported currency rejection before Stripe; `currency_not_supported` handling.

### Frontend (React / Vite)
- Production build passes (1,684 modules transformed).
- Currency display layer (`src/lib/currency.js`, `src/context/CurrencyContext.jsx`): INR/USD/EUR/GBP/AED/CAD/AUD, Intl formatting, exchange-rate caching (26h cap), display-preference selector in Navbar.
- Listing create/edit forms include currency selector.
- Checkout and confirmation pages show listing-currency pricing with a note that Stripe charges the listing currency.
- Confirmation state derived from backend-verified booking/payment status (not client-assumed).
- Token restore session verifies against backend; temporary failures preserve cached session.

### Testing
- Backend: 17 suites / 354 tests passing on 2026-12-10 (Jest + Supertest + MongoDB Memory Server; Stripe/Cloudinary mocked). Includes 17 focused cleanup-queue tests and 22 image-management tests. No suite timed out.
- Frontend: 35 tests passing (Node.js test runner) on 2026-12-10.
- Production build: passes (1,684 modules transformed) on 2026-12-10.

## 2. Missing Implementation

| Area | Gap |
|------|-----|
| Stripe live credentials | No production Stripe secret key or webhook secret configured; webhook endpoint not registered in Stripe Dashboard. |
| Stripe live verification | No live Stripe test-mode or production charge/refund verification performed; all automated tests mock Stripe. |
| Cloudinary live credentials | No production Cloudinary cloud name/api key/secret configured; no real Cloudinary account exercised. |
| Image deletion live verification | The MongoDB retry queue is implemented and covered by mocked tests (BUG-032). A real Cloudinary account has not been used to confirm upload, delete, or retry. |
| Structured logging | Only `console.log`/`console.error`; no structured logging library (e.g., Winston/Pino), no log rotation, no centralized log destination. |
| Database backup | No backup strategy, dump/restore procedure, or point-in-time recovery documented. |
| Monitoring/alerting | No uptime monitoring, APM, error tracking, or alerting integration. |
| Production CORS | CORS allows a single exact origin only; no support for multiple verified production origins. |
| Rate limiting | One global limiter; no endpoint-specific limits for auth/payment routes. |
| Reverse proxy config | No Nginx/Apache or platform-as-a-service configuration provided. |
| Deployment docs | README covers local dev; production deployment instructions are incomplete (noted in bug tracker). |
| Request tracing | No request ID or trace correlation across services. |
| Email live provider | SMTP configured via env but uses Ethereal placeholder by default; no production SMTP verification. |

## 3. External Account / Configuration Requirements

The following must be provisioned in private environment files (never committed). I did not read or display any `.env` values; variable names below come from `server/.env.example` and `client/.env.example` templates.

### Backend (`server/.env`)
- `MONGODB_URI` — production MongoDB connection string (Atlas or self-hosted).
- `JWT_SECRET` — long random production secret (not a placeholder).
- `JWT_EXPIRE` — token expiry (default `30d`).
- `FRONTEND_URL` — production frontend origin for CORS and success/cancel URLs.
- `STRIPE_ENABLED` — `true` to enable payments in production.
- `STRIPE_SECRET_KEY` — Stripe secret key (`sk_live_...` for production; `sk_test_...` for test mode).
- `STRIPE_WEBHOOK_SECRET` — Stripe webhook signing secret (`whsec_...`).
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — Cloudinary credentials.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — production email provider.
- `NODE_ENV=production`.

### Frontend (`client/.env`)
- `VITE_API_BASE_URL` — production backend `/api` base URL.
- `VITE_STRIPE_PUBLISHABLE_KEY` — Stripe publishable key (only needed if client-side Stripe is added; current flow redirects to backend-created Checkout Sessions).
- `VITE_GOOGLE_MAPS_API_KEY` — Google Maps credentials (if map features are used live).

### Stripe Dashboard (production)
- Register webhook endpoint: `https://<backend>/api/payment/webhook`.
- Subscribe to events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`.
- Obtain webhook signing secret (`whsec_...`) for `STRIPE_WEBHOOK_SECRET`.

### MongoDB (production)
- Provision cluster, create database user, obtain connection string.
- Run `scripts/migrateReviewBookingIndex.js` before startup (required by backend).

## 4. Security Risks

| Risk | Severity | Detail |
|------|----------|--------|
| Stripe disabled silently | High | When Stripe env is missing/invalid, `stripe` is `null` and payment routes return 503. This is intentional and safe (no fallback to simulated success), but the frontend must surface the message clearly. |
| CORS single origin | Medium | Only `FRONTEND_URL` is allowed; multiple deployment origins (staging, custom domains) require code/env changes. |
| Global rate limit only | Medium | Auth and payment endpoints share the same 300/15min limit; brute-force or payment abuse not separately throttled. |
| Cloudinary orphaned assets | Low/Medium | Post-commit delete failures are queued in MongoDB and retried (BUG-032). An asset can still remain if all 5 attempts fail (the job is then deleted and logged), if the process exits before the un-awaited `enqueue` insert finishes, or if a pre-commit upload-rollback delete fails (those paths are logged only). An active lease blocks a second claim; an expired lease can be recovered. Simultaneous `updateMany` claims are not test-covered. |
| No structured logging | Medium | Production incidents harder to diagnose; `console.error` may include request data if not carefully scoped. |
| No database backups | High | Data loss risk with no documented dump/restore or PITR procedure. |
| Token in localStorage | Low/Medium | Frontend stores JWT in `localStorage` (XSS exposure); logout revokes server-side via tokenVersion but cannot revoke if server unreachable. |
| Webhook raw body | Low | Correctly implemented (raw body for signature verification); no bypass identified. |
| File upload | Low/Medium | Multer memory storage + MIME + file-signature validation + 10MB cap; acceptable, but no virus scanning. |

No evidence of: hardcoded secrets, bypassed payment validation, simulated successful payments, weakened ownership/amount checks, or missing webhook signature verification.

## 5. Required Code Changes

The following recommendations are still open. The Cloudinary retry queue is implemented and is not in this list.

1. **Structured logging** — add Winston/Pino with JSON output, log rotation, and request ID correlation.
2. **Endpoint-specific rate limiting** — stricter limits on `/api/auth/*` and `/api/payment/*`.
3. **CORS origin list** — support comma-separated `ALLOWED_ORIGINS` parsed at startup.
4. **Production deployment docs** — environment checklist, reverse-proxy example, migration run order, rollback steps.
5. **Database backup procedure** — `mongodump` schedule, restore test, PITR guidance for MongoDB Atlas.
6. **Health check expansion** — include DB + Stripe client state + Cloudinary config presence in `/ready` or a new `/health/detailed` (non-secret).
7. **Frontend build env validation** — fail `vite build` if required `VITE_*` variables are missing in production mode.

The Cloudinary deletion retry queue (BUG-032) is implemented. Remaining follow-up is live-account verification, not a new queue.

No changes to existing Stripe security, ownership checks, amount verification, or webhook idempotency are recommended; they are already robust.

## 6. Testing Strategy

### Pre-production (staging, no real charges)
- Backend test suite against MongoDB Memory Server: 17 suites / 354 tests passing on 2026-12-10; keep green.
- Frontend test suite: 35 tests passing on 2026-12-10; keep green.
- Frontend production build: keep passing.
- Stripe config/bootstrap tests (`stripeConfig.test.js`, `stripeBootstrap.test.js`, `stripeDisabled.test.js`) validate enabled/disabled/invalid-credential states without real keys.
- Stripe disabled test mode: verify 503 responses on webhook/verify/booking when `STRIPE_ENABLED=false` or credentials missing (covered by `stripeDisabled.test.js`).

### Stripe live test mode (requires real test credentials)
- Configure `sk_test_...` / `whsec_test_...` in staging env.
- Forward Stripe test events via `stripe listen --forward-to <staging>/api/payment/webhook`.
- Create real Checkout Sessions in test mode; verify webhook confirms booking as paid.
- Test refund flow in test mode; verify idempotent webhook redelivery.
- Verify unsupported currency is rejected by Stripe and surfaces `currency_not_supported`.
- Verify payment failure (expired/failed) releases reserved nights and does not confirm booking.

### Cloudinary live (requires real credentials)
- Upload/listing image and profile image flows against real Cloudinary; verify secure_url/public_id stored.
- Verify image deletion on update/remove against a real account. Mocked tests already cover post-commit enqueue, MongoDB persistence across scheduler restart, and reclaim after an expired lease.
- Verify invalid file types and oversized files are rejected.

### Production smoke (requires production credentials)
- `/health` returns 200; `/ready` returns 200 after DB connection and index creation.
- Checkout flow end to end in live mode (with a real card or Stripe test card in live-equivalent staging).
- Webhook delivery verified in Stripe Dashboard (event deliveries returning 200).

## 7. Recommended Implementation Order

1. **Stripe live credentials + webhook registration** (Phase 1 prerequisite for payments).
2. **Cloudinary live credentials** (Phase 2 prerequisite for image uploads).
3. **Cloudinary deletion retry queue** — implemented and verified with mocked tests on 2026-12-10 (BUG-032). Live retry confirmation remains item 10.
4. **Structured logging + request ID** (Phase 4 observability foundation).
5. **Endpoint-specific rate limiting + CORS origin list** (Phase 4 hardening).
6. **Database backup procedure + restore test** (Phase 3 data safety).
7. **Production deployment documentation** (README + runbook; Phase 3).
8. **Expanded health endpoint** (Phase 4 observability).
9. **Stripe live test-mode verification** (do not use real payments; use Stripe test cards).
10. **Cloudinary live verification** (upload/delete flows against real account).

## Deliverable Restrictions Observed

- `.env` files were not read, printed, or modified.
- No credentials or API keys were exposed.
- No real payments were made; no database records deleted.
- Nothing was deployed; no production code was modified.
- The unrelated nested `agent_platform` directory was not touched.
- No completed features were rebuilt.

This report is an inspection artifact only. It does not verify live Stripe, Cloudinary, SMTP, or production MongoDB behavior, all of which require real service credentials and are listed in Section 3.