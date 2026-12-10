# Phase 6, Milestone 6.3: Atomic Rating Recalculation

## Implementation

- Added a shared `recalculateListingRating` service that aggregates approved reviews in MongoDB using `$group`, `$sum`, and `$avg`.
- `averageRating` preserves the existing one-decimal rounding behavior. `reviewCount` counts only approved reviews. When no approved reviews exist, both fields are set to zero.
- Added a `ratingRevision` field to the Listing model with `select: false`, so it is an internal concurrency token and is not included in ordinary listing responses.
- Each recalculation atomically increments the listing revision, aggregates current review data, then updates both aggregate fields only if that revision is still current. If a concurrent recalculation advanced the revision, it retries against the latest revision rather than letting an older calculation overwrite newer values.
- Review creation and the existing admin approve/reject operation await recalculation. Reporting/unreporting does not change rating inclusion and does not trigger recalculation.
- There is no review deletion operation in the current routes/controllers. The recalculation service still handles an empty approved-review set correctly.
- No moderation workflow or frontend behavior was added.

## Consistency and failure handling

The review write and listing aggregate update are separate MongoDB operations; this implementation does not require transactions or a replica set. The revision-guarded compare-and-set prevents stale concurrent aggregate writes across application instances.

If aggregation or the conditional listing update fails, the request fails with an error response rather than reporting success. The review mutation may already be committed when recalculation fails, so the listing aggregate may remain stale until a successful recalculation runs. A later successful review/approval change or an explicit service invocation will recalculate it. There is no background repair queue in this milestone.

## Changed files

- `server/models/Listing.js`
- `server/services/reviewRatingService.js` (new)
- `server/controllers/reviewController.js`
- `server/controllers/adminController.js`
- `server/__tests__/review.test.js`
- `IMPLEMENTATION_ROADMAP.md`
- `BUG_TRACKER.md`
- `FEATURE_STATUS.md`
- `PHASE6_MILESTONE_6_3_REPORT.md` (new)

No client files changed.

## Verification

- Focused review suite: **1 suite, 41 tests passed**.
- Focused listing suite: **1 suite, 65 tests passed**.
- Complete backend suite: **13 suites, 221 tests passed**.
- Coverage includes multiple ratings, average/count, admin approval and rejection, empty results, concurrent submissions, simulated aggregate-write failure, and preservation of other listing fields.
- Tests use MongoDB Memory Server. No live MongoDB or external service was used.
- Frontend tests/build were not rerun because there were no client changes.

## Remaining limitations

- A review can persist even if its required aggregate write fails; the API returns an error, but there is no automatic repair queue or transaction to roll back the review.
- Any existing review write/delete path added later must invoke the shared recalculation service. No delete route currently exists.
- Moderation-specific rating policy and broader review moderation remain outside this milestone.
