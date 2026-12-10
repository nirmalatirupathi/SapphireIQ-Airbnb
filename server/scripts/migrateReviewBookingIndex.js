import mongoose from 'mongoose';
import { pathToFileURL } from 'url';
import Review from '../models/Review.js';

const isBookingIndex = (index) =>
  Object.keys(index.key || {}).length === 1 && index.key.booking === 1;

const isDesiredBookingIndex = (index) =>
  isBookingIndex(index) &&
  index.unique === true &&
  index.partialFilterExpression?.booking?.$type === 'objectId';

const isLegacyUniqueIndex = (index) =>
  index.unique === true &&
  Object.keys(index.key || {}).length === 2 &&
  index.key.listing === 1 &&
  index.key.guest === 1;

export class ReviewBookingIndexMigrationConflictError extends Error {
  constructor({ duplicates = [], invalidReferences = [] }) {
    super('Review booking reference conflicts must be resolved before index migration.');
    this.name = 'ReviewBookingIndexMigrationConflictError';
    this.duplicates = duplicates;
    this.invalidReferences = invalidReferences;
  }
}

export const migrateReviewBookingIndex = async (ReviewModel = Review) => {
  const collection = ReviewModel.collection;
  const invalidReferences = await collection
    .aggregate([
      { $match: { booking: { $exists: true, $ne: null } } },
      { $match: { $expr: { $ne: [{ $type: '$booking' }, 'objectId'] } } },
      { $project: { _id: 1, booking: 1 } },
      { $limit: 100 },
    ])
    .toArray();
  const duplicates = await collection
    .aggregate([
      { $match: { booking: { $exists: true, $ne: null } } },
      {
        $group: {
          _id: '$booking',
          reviewIds: { $push: '$_id' },
          count: { $sum: 1 },
        },
      },
      { $match: { count: { $gt: 1 } } },
      { $limit: 100 },
    ])
    .toArray();

  if (duplicates.length || invalidReferences.length) {
    throw new ReviewBookingIndexMigrationConflictError(
      {
        duplicates: duplicates.map(({ _id, reviewIds, count }) => ({
          bookingId: String(_id),
          reviewIds: reviewIds.map(String),
          count,
        })),
        invalidReferences: invalidReferences.map(({ _id, booking }) => ({
          reviewId: String(_id),
          value: String(booking),
        })),
      }
    );
  }

  const indexes = await collection.indexes();
  const bookingIndex = indexes.find(isBookingIndex);
  if (bookingIndex && !isDesiredBookingIndex(bookingIndex)) {
    throw new Error(
      `Existing booking index "${bookingIndex.name}" has incompatible options; review it manually.`
    );
  }

  let bookingIndexCreated = false;
  if (!bookingIndex) {
    await collection.createIndex(
      { booking: 1 },
      {
        name: 'booking_1_unique_objectid',
        unique: true,
        partialFilterExpression: { booking: { $type: 'objectId' } },
      }
    );
    bookingIndexCreated = true;
  }

  const legacyIndexes = indexes.filter(isLegacyUniqueIndex);
  for (const index of legacyIndexes) {
    await collection.dropIndex(index.name);
  }

  return {
    bookingIndexCreated,
    legacyIndexesDropped: legacyIndexes.map((index) => index.name),
  };
};

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Review index migration requires MONGODB_URI from the process environment.');
    process.exitCode = 1;
  } else {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
      const result = await migrateReviewBookingIndex();
      console.log(
        `Review booking index ready; created=${result.bookingIndexCreated}; ` +
          `legacyIndexesDropped=${result.legacyIndexesDropped.length}.`
      );
    } catch (error) {
      if (error instanceof ReviewBookingIndexMigrationConflictError) {
        console.error(
          `${error.message} Duplicate references: ${JSON.stringify(error.duplicates)}; ` +
            `invalid references: ${JSON.stringify(error.invalidReferences)}`
        );
      } else {
        console.error(
          `Review index migration failed (${error.name || 'Error'}). ` +
            'No review documents were deleted.'
        );
      }
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
}
