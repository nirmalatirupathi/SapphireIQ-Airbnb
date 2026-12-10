# Phase 5 Milestone 5.2: Coordinates and Geospatial Search

## Result

Milestone 5.2 is implemented and verified. Listings continue to store valid coordinates as GeoJSON `Point` values with coordinate order `[longitude, latitude]`. Geographic filtering is available through the existing public `GET /api/listings` endpoint. No booking, payment, refund, webhook, or unrelated nested `agent_platform` code was changed.

## Files changed

- `server/models/Listing.js` — makes the GeoJSON location optional, validates its coordinate pair and bounds at the model layer, and retains the `2dsphere` index.
- `server/middleware/listingValidation.js` — validates listing-search coordinates and radius.
- `server/routes/listingRoutes.js` — attaches geographic query validation to `GET /`.
- `server/controllers/listingController.js` — applies indexed spherical radius filtering and stops creating fake `[0,0]` locations for listings submitted without coordinates.
- `server/server.js` — waits for Listing indexes, including the `2dsphere` index, before opening the HTTP listener.
- `server/__tests__/listing.test.js` — adds MongoDB-backed geospatial/index/search/filter/coordinate tests.
- `client/src/pages/Explore.jsx` — adds optional latitude, longitude, and radius inputs while preserving existing filters; prevents submitting only one coordinate.
- `IMPLEMENTATION_ROADMAP.md` — records Milestone 5.2 progress and verification.
- `FEATURE_STATUS.md` — records geospatial search and updated suite totals.
- `BUG_TRACKER.md` — records completion of the missing geospatial-search behavior.
- `PHASE5_MILESTONE2_REPORT.md` — this report.

## Behavior

- The API accepts `lat` and `lng` together and an optional `radiusKm`.
- The default radius is 25 km; valid configured radii are greater than 0 and no more than 500 km.
- MongoDB `$geoWithin` with `$centerSphere` performs radius filtering against the existing `2dsphere` index. The radius is converted to radians using an Earth radius of 6,378.1 km.
- Geographic filtering is combined with existing destination, property type, price, capacity, bedroom/bathroom, amenities, and rating filters. Existing sorting and pagination behavior is retained.
- Invalid/missing coordinate pairs, out-of-range values, and invalid radii return HTTP 400 with a safe validation error.
- New listings without coordinates have no location field. They appear in ordinary searches and do not match a coordinate-radius query.
- The Explore page exposes optional coordinate/radius controls. Existing destination and filter controls remain available.

## Tests and build

Focused command: `npm test -- --runTestsByPath __tests__/listing.test.js` (from `server`)

Result: **1 suite passed, 43 tests passed.**

Geospatial test cases cover:

- Creation of a `2dsphere` listing index.
- Invalid coordinates, incomplete coordinate pairs, and invalid/out-of-range radii.
- Search results inside and outside the requested radius.
- Listings without coordinates in geospatial and ordinary destination searches.
- Geographic search combined with city, property, price, capacity, and rating filters.
- Coordinate updates affecting radius-search results.
- Invalid GeoJSON coordinates rejected by Mongoose.

Full backend command: `npm test` (from `server`)

Result: **10 suites passed, 121 tests passed**, including the existing booking and payment regression suites.

Frontend command: `npm test` (from `client`)

Result: **8 tests passed, 0 failed.**

Production build command: `npm run build` (from `client`)

Result: **Passed; Vite transformed 1,671 modules.**

The geospatial integration tests use MongoDB Memory Server with real Mongoose models and a real MongoDB geospatial index. No live external API calls were made. `.env` was not accessed or modified.

## Remaining risks and limitations

- Before this milestone, listings created without submitted coordinates were saved with `[0,0]`. Those legacy records are syntactically valid and indistinguishable from intentionally supplied `[0,0]` coordinates using current stored data. They may therefore appear in searches near the Gulf of Guinea until reviewed/corrected using trusted source data. The implementation does not destructively rewrite existing coordinates.
- Startup now awaits Listing index creation. Existing documents with malformed non-GeoJSON location data could cause the MongoDB index build to fail; no such records were found in the isolated integration tests, and production data was not inspected.
- Radius results are not returned sorted by distance; the existing sort contract is preserved.
- The Explore page accepts manual coordinates; geocoding/current-location detection is not part of this milestone.
- Coordinate updates are supported by the API, but the edit listing form still has no dedicated coordinate-edit controls.
- Search validation only validates geographic parameters; other pre-existing search parameter validation remains outside this milestone.
