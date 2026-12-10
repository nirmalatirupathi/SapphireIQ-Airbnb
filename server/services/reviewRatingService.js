import mongoose from 'mongoose';
import Listing from '../models/Listing.js';
import Review from '../models/Review.js';

const MAX_RECALCULATION_ATTEMPTS = 20;

export const recalculateListingRating = async (listingId) => {
  const listing = await Listing.findOneAndUpdate(
    { _id: listingId },
    { $inc: { ratingRevision: 1 } },
    { new: true }
  )
    .select('+ratingRevision')
    .lean();

  if (!listing) {
    throw new Error('Cannot recalculate rating for a missing listing');
  }

  let ratingRevision = listing.ratingRevision;
  for (let attempt = 0; attempt < MAX_RECALCULATION_ATTEMPTS; attempt += 1) {
    const [stats] = await Review.aggregate([
      {
        $match: {
          listing: new mongoose.Types.ObjectId(listingId),
          isApproved: true,
        },
      },
      {
        $group: {
          _id: null,
          reviewCount: { $sum: 1 },
          averageRating: { $avg: '$rating' },
        },
      },
    ]);

    const reviewCount = stats?.reviewCount || 0;
    const averageRating = stats
      ? Math.round(stats.averageRating * 10) / 10
      : 0;
    const result = await Listing.updateOne(
      { _id: listingId, ratingRevision },
      {
        $set: { averageRating, reviewCount },
      }
    );

    if (result.matchedCount === 1) {
      return { averageRating, reviewCount };
    }

    const latestListing = await Listing.findById(listingId)
      .select('+ratingRevision')
      .lean();
    if (!latestListing) {
      throw new Error('Cannot recalculate rating for a missing listing');
    }
    ratingRevision = latestListing.ratingRevision;
  }

  throw new Error('Listing rating changed too frequently to recalculate safely');
};
