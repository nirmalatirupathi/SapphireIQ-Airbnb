# SapphireIQ Stays Project Audit

## Audit Scope

The audited application is the React/Vite client and Node.js/Express server under `ai_agent_platform/client` and `ai_agent_platform/server`. The separate `agent_platform` directory is not the SapphireIQ application and is not included.

## Actual Technology Stack

### Frontend
- React 18
- Vite 5
- JavaScript/JSX
- React Router 6
- Axios
- Tailwind CSS 3
- React Hot Toast
- Lucide React

### Backend
- Node.js with ES modules
- Express 4
- MongoDB/Mongoose 8
- JWT and bcryptjs
- Stripe
- Cloudinary and Multer
- Nodemailer
- Helmet, CORS, rate limiting, mongo-sanitize, xss-clean
- Jest, Supertest, and mongodb-memory-server dependencies

## Directory Structure

### Frontend
- `src/pages`: 26 route pages for guest, host, admin, and informational flows
- `src/components`: navigation, footer, cards, map, logo, and skeleton components
- `src/context/AuthContext.jsx`: localStorage-based authentication state
- `src/lib/api.js`: Axios API client
- `src/App.jsx`: route and role-based route declarations

### Backend
- `models`: User, Listing, Booking, Review, Wishlist, Payment, and Notification
- `routes`: auth, listings, bookings, reviews, users, host, admin, payment, and contact
- `controllers`: matching controller implementations
- `middleware`: JWT protection, role checks, uploads, and error handling
- `config`: MongoDB, Stripe, Cloudinary, and email configuration

## Implemented Areas

### Authentication and Users
- Registration and login endpoints
- bcrypt password hashing through a Mongoose pre-save hook
- JWT generation and protected-route middleware
- Profile retrieval/update and password change
- Guest-to-host role activation
- Admin suspend/reactivate operations

### Listings
- Listing CRUD controllers and routes
- Cloudinary image upload support
- Search, pagination metadata, sorting, and several filters
- Host-owned listing retrieval
- Listing approval and suspension fields and admin operations

### Bookings
- Server-created booking totals
- Check-in/check-out, guest capacity, availability, and overlap checks
- Stripe Checkout session creation
- Guest trip retrieval and cancellation
- Host reservation retrieval and accept/reject actions

### Reviews and Wishlist
- Completed-stay review eligibility checks
- Duplicate review prevention
- Review and listing rating aggregation
- Wishlist create/remove/check operations

### Payments
- Stripe Checkout configuration
- Raw webhook route ordering
- Signature verification
- Checkout completion and async failure handlers
- Payment model and records

### Frontend
- Guest, host, and admin route structure
- Authentication context and token interceptor
- Home, Explore, listing detail, checkout, confirmation, trips, profile, wishlist
- Host listing and reservation pages
- Admin user, listing, booking, and review pages
- Responsive CSS and loading components

## Critical Findings

1. **BROKEN: Automated test suite**
   - `npm test -- --runInBand` finds zero project tests and exits with code 1.
   - No existing test files were found outside dependencies.

2. **BROKEN: MongoDB-dependent server startup**
   - The server calls `listen()` and MongoDB connection is attempted asynchronously.
   - Startup can appear successful while database operations remain unavailable.
   - The environment file is not supplied as runtime configuration.

3. **BROKEN: Booking concurrency**
   - Availability is checked by a separate read followed by `Booking.create`.
   - Two simultaneous requests can both pass overlap checks and create conflicting bookings.
   - There is no transaction, atomic reservation lock, or conflict-safe unique constraint.

4. **BROKEN: Stripe price and payment verification**
   - The checkout session is server-priced, but `/payment/verify` trusts a caller-provided Stripe session ID and reports Stripe status without binding it to the authenticated user's booking.
   - The confirmation page does not call verification and always shows a confirmation heading.
   - Cancellation currently marks payment as refunded without executing a Stripe refund.

5. **PARTIALLY COMPLETED: Raw webhook behavior**
   - The webhook route uses `express.raw` and is mounted as part of payment routes.
   - Global `express.json()` is registered before the route, but `express.raw` on the route should preserve the webhook body in normal Express route handling.
   - The Stripe client can throw during module initialization if `STRIPE_SECRET_KEY` is absent in the runtime environment.

6. **PARTIALLY COMPLETED: Date validation**
   - Past dates are not consistently rejected on the server.
   - Invalid date strings can produce invalid `Date` values and nonspecific failures.
   - Guest count is not checked for integer or minimum values consistently.

7. **PARTIALLY COMPLETED: Review eligibility**
   - Reviews require `booking.status === 'completed'`.
   - No production mechanism was found that transitions paid bookings from `confirmed` to `completed`.
   - Duplicate prevention uses listing plus guest rather than uniquely booking plus guest, although a review schema also has the listing/guest unique index.

8. **PARTIALLY COMPLETED: Host authorization**
   - Update/delete routes allow `isHost`, but controller checks permit an admin to modify another user's listing.
   - Host reservation ownership is checked at the booking level.

9. **PARTIALLY COMPLETED: Image management**
   - Upload validation checks extension and MIME type.
   - Listing update deletes all existing images before new upload results are obtained.
   - Failed update uploads can leave the listing with no images.
   - Profile image upload is not implemented.

10. **PARTIALLY COMPLETED: Authentication state**
   - Authentication is restored from localStorage and not validated through `/auth/profile` on startup.
   - Stale or suspended users may remain present until an API call or the first request.
   - Logout is client-only and has no logout API or server-side revocation.

11. **PARTIALLY COMPLETED: Security configuration**
   - Global JSON and sanitizer middleware are present.
   - CORS allows only one exact origin.
   - There is no general input validation layer on most routes.
   - Rate limiting covers all routes with a single global limit.
   - `JWT_SECRET` has no startup validation.
   - `xss-clean` is deprecated and route-level validation remains necessary.

12. **PARTIALLY COMPLETED: Frontend behavior**
   - The production build succeeds.
   - Explore does not expose a working pagination control or a real sort control.
   - Amenities filters are present in the API but not in the Explore form.
   - Some confirmation content reports paid status without verified server state.
   - The confirmation route is not protected.

13. **NOT IMPLEMENTED: Deployment and integration verification**
   - No verified MongoDB connection is present.
   - Stripe and Cloudinary credentials are placeholders.
   - Google Maps key configuration exists as an example, while actual map behavior requires verification.
   - Deployment guide exists only as high-level README instructions.

## Database and Schema Findings

- Core User, Listing, Booking, Review, Wishlist, and Payment entities exist.
- Fields, relationships, timestamps, and indexes are generally represented.
- Required `email` uniqueness is implemented.
- Review and wishlist unique constraints exist.
- No atomic booking date/availability model or transaction pattern exists.
- No migration mechanism or schema versioning exists.
- No data retention or soft-delete policy is documented.

## Existing Tests

- `npm test -- --runInBand` found no project tests.
- Frontend package has no test script.
- Jest/Supertest/mongodb-memory-server dependencies exist, but no authored test suite was found.

## Baseline Validation

| Check | Result |
|---|---|
| Frontend production build | PASSED |
| Frontend build output | 1669 modules transformed; 349.83 KB JavaScript bundle |
| Backend test discovery | FAILED: no tests found |
| Server startup with credentials | NEEDS TESTING |
| MongoDB connection | NEEDS TESTING |
| Stripe integration | NEEDS TESTING |
| Cloudinary integration | NEEDS TESTING |
| Google Maps integration | NEEDS TESTING |
