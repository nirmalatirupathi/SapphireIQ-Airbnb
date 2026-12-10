# Phase 5 Milestone 5.3: Image Management and Profile Uploads

## Result

Milestone 5.3 is implemented. Listing image changes are authorized against stored listing state, and profile images are tied to the authenticated user. All Cloudinary operations in tests are mocked. No `.env` file or real API credentials were accessed or changed; no live Cloudinary or Stripe operations were performed.

## Files changed

- `server/utils/cloudinaryImages.js` — shared Cloudinary stream-upload and image-deletion helpers.
- `server/middleware/upload.js` — exact extension/MIME allowlist, 10 MiB file limit, safe Multer errors, and image-signature checks.
- `server/middleware/listingValidation.js` — validates the retained listing-image identifier list.
- `server/models/User.js` — stores an unselected `avatarPublicId` and removes it from safe user objects.
- `server/controllers/listingController.js` — preserves images by default, adds new images, removes selected stored images after save, cleans new uploads after failed saves/uploads, and cleans stored images after authorized listing deletion.
- `server/controllers/authController.js` — adds authenticated profile image upload/replacement and compensating cleanup.
- `server/routes/listingRoutes.js` — uses shared upload parsing and image-content validation.
- `server/routes/authRoutes.js` — adds `PUT /api/auth/profile/avatar`.
- `server/__tests__/listing.test.js` — updates the upload fixture to have a valid PNG signature.
- `server/__tests__/imageManagement.test.js` — new MongoDB-backed listing/profile image tests with Cloudinary mocked.
- `client/src/pages/EditListing.jsx` — supports removing selected existing images and adding up to ten total images.
- `client/src/pages/Profile.jsx` — adds profile photo selection, preview, and upload.
- `IMPLEMENTATION_ROADMAP.md` — records Milestone 5.3 progress and verification.
- `FEATURE_STATUS.md` — records image/profile upload status and updated test totals.
- `BUG_TRACKER.md` — closes the listing-image replacement and profile-upload issues and records the post-commit cleanup limitation.
- `PHASE5_MILESTONE3_REPORT.md` — this report.

## Implemented behavior

### Listing images

- Listing updates preserve every existing image unless the request explicitly submits `retainedImageIds`.
- The server checks every retained identifier against the authorized listing's persisted image records. Unknown IDs are rejected; URLs and client-supplied public IDs are never passed to Cloudinary deletion.
- New files are uploaded before persistence. The final image list is saved first, and only then are deselected stored assets deleted.
- Existing images are not deleted before uploads or database persistence succeed. Newly uploaded assets are deleted on upload/persistence failure where Cloudinary allows cleanup.
- Authorized listing deletion removes the listing first and then deletes its stored image assets. Admin access remains supported.
- A listing may have zero images after an update to preserve compatibility with existing image-less listings. The total image count is capped at ten.

### Profile images

- Authenticated users upload to `PUT /api/auth/profile/avatar` using the multipart field `image`.
- The profile user is resolved from the verified request identity; a client-supplied user ID is ignored.
- The new image is uploaded and saved before deleting the prior asset.
- Cloudinary's public ID is stored in `User.avatarPublicId` with `select: false` and excluded from safe user responses.
- A failed database save attempts to delete the newly uploaded asset while preserving the previous profile image.

### Upload validation and cleanup reporting

- Uploads require an allowed extension and matching declared MIME (`jpeg`, `jpg`, `png`, or `webp`) and a matching file signature.
- Multer enforces a 10 MiB per-file limit. Listing uploads are limited to ten files, with the final retained-plus-new image count also limited to ten.
- Provider errors are not returned to clients. Upload and persistence failures use safe messages.
- If an old asset cannot be deleted after the database commit, the API keeps the committed image state, logs a generic cleanup error, and returns `X-Cloudinary-Cleanup-Pending: true`.

## Tests and verification

Focused command: `npm test -- --runTestsByPath __tests__/listing.test.js __tests__/imageManagement.test.js` (from `server`)

Result: **2 suites passed, 65 tests passed.**

The focused tests cover listing image preservation/addition/removal, unknown ID rejection, host ownership, admin permission, MIME/signature/size/file-count limits, Cloudinary upload failures, database create/update/delete failures, profile upload/replacement, identity binding, and cleanup failures. MongoDB uses MongoDB Memory Server; Cloudinary is mocked.

Full backend command: `npm test` (from `server`)

Result: **11 suites passed, 143 tests passed**, including existing booking, payment, webhook, and geospatial tests.

Frontend command: `npm test` (from `client`)

Result: **8 tests passed, 0 failed.**

Production build command: `npm run build` (from `client`)

Result: **Passed; Vite transformed 1,671 modules.**

## Remaining limitations

- Cloudinary deletion failures after a successful database change leave orphaned provider assets. The response header and generic server log signal this, but no durable retry queue or automatic retry worker exists.
- Provider behavior, upload transformations, and deletion semantics were mocked; no real Cloudinary account was exercised.
- File-signature checks verify common format signatures, not complete image decoding. Cloudinary performs provider-side decoding when an upload is accepted.
- The frontend exposes a single profile-photo uploader; profile image removal without replacement is not implemented.
