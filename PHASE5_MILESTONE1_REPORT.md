# Phase 5 Milestone 5.1: Listing Validation and API Security

## Result

Milestone 5.1 is implemented and verified. Work was limited to listing input validation, listing ownership/admin authorization coverage, and the existing edit form's multipart compatibility. No later Phase 5 milestones were started.

## Files changed

- `server/middleware/listingValidation.js` — new strict create/update validation and input normalization.
- `server/routes/listingRoutes.js` — runs validation after authentication, role checks, and multipart parsing.
- `server/controllers/listingController.js` — consumes normalized numeric/amenity values and persists validated coordinates, including zero-valued coordinates.
- `server/__tests__/listing.test.js` — new MongoDB Memory Server integration tests; Cloudinary uploads are mocked.
- `client/src/pages/EditListing.jsx` — submits only newly selected `File` objects instead of serializing existing image metadata as body fields.
- `IMPLEMENTATION_ROADMAP.md` — records verified Milestone 5.1 progress.
- `BUG_TRACKER.md` — closes listing request-validation bug and narrows the remaining validation issue to other routes.
- `FEATURE_STATUS.md` — records listing validation, ownership, and current suite status.
- `PHASE5_MILESTONE1_REPORT.md` — this report.

## Implemented

- Required create fields and supplied update fields are checked for valid strings, model-supported property/cancellation values, and time formats.
- Prices and fees must be finite and nonnegative. Capacity, bedrooms, and bathrooms must be whole numbers within the existing model bounds.
- Amenities accept the frontend's JSON-encoded multipart array or an array input; malformed arrays, non-string entries, empty items, excessive lengths, and excessive item counts are rejected.
- Coordinates use the existing `lat`/`lng` contract. Both must be supplied together, latitude is restricted to -90..90, longitude to -180..180, and numeric zero is handled correctly. Coordinates are normalized and stored as GeoJSON `[longitude, latitude]`.
- Unexpected body fields—including `host`, approval state, image metadata, and system-managed values—are rejected before controller-side Cloudinary calls or database writes.
- Validation errors return HTTP 400 with a stable `{ success, message, errors }` response shape.
- Existing host ownership checks remain in place for update/delete; the tests confirm a host cannot change another host's listing and admins retain access.
- The edit form no longer submits existing image objects as text fields. Newly selected images continue to use the existing upload route.

## Tests and build

Focused command: `npm test -- --runTestsByPath __tests__/listing.test.js` (from `server`)

Result: **1 suite passed, 15 tests passed.**

Exact listing test names:

1. `accepts valid multipart input and normalizes form values and coordinates`
2. `rejects malformed price before uploading or saving`
3. `rejects negative fee before uploading or saving`
4. `rejects capacity outside schema range before uploading or saving`
5. `rejects fractional bedroom count before uploading or saving`
6. `rejects out-of-range latitude before uploading or saving`
7. `rejects unpaired coordinates before uploading or saving`
8. `rejects malformed amenities JSON before uploading or saving`
9. `rejects non-string amenity before uploading or saving`
10. `rejects missing required fields and unexpected protected fields`
11. `accepts valid partial updates, including zero-valued coordinates`
12. `rejects malformed, unexpected, and protected update fields without saving`
13. `prevents a host from updating or deleting another host listing`
14. `allows a host to delete their own listing`
15. `preserves admin permission to update and delete listings`

Full backend command: `npm test` (from `server`)

Result: **10 suites passed, 93 tests passed.**

Frontend command: `npm test` (from `client`)

Result: **8 tests passed, 0 failed.**

Production build command: `npm run build` (from `client`)

Result: **Passed; Vite transformed 1,671 modules.**

The listing integration tests use an isolated MongoDB Memory Server with real Mongoose models and authenticated Supertest requests. Cloudinary upload calls are mocked; no external image, Stripe, or payment operations were performed.

## Remaining risks and out of scope

- Cloudinary's real upload behavior and provider failures were not exercised. Image replacement/deletion lifecycle work remains open under BUG-011 and is deferred to a later milestone.
- Coordinate input and persistence are covered, but 2dsphere-backed search behavior is not implemented by this milestone.
- Explore amenities UI, pagination/sorting, Cloudinary deletion/profile image support, and broader image verification remain outstanding Phase 5 work.
- Strict request validation in this milestone applies to listing creation and updates; other API routes still need separate validation work.
- The frontend edit screen does not currently expose coordinate editing, although the API validates and accepts coordinate updates.
- No `.env` file was accessed or changed.
