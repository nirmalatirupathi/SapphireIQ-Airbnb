import { asyncHandler } from '../middleware/errorHandler.js';
import mongoose from 'mongoose';
import Review from '../models/Review.js';
import Booking from '../models/Booking.js';
import Listing from '../models/Listing.js';
import { recalculateListingRating } from '../services/reviewRatingService.js';

const createReview = asyncHandler(async (req, res) => {
  const body = req.body;
  const { bookingId } = req.params;

  if (!mongoose.isObjectIdOrHexString(bookingId)) {
    return res.status(400).json({ message: 'Invalid booking ID' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ message: 'Invalid review data' });
  }
  const allowedFields = new Set(['rating', 'comment', 'listingId']);
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return res.status(400).json({ message: 'Unexpected fields in review request' });
  }
  if (body.listingId !== undefined && !mongoose.isObjectIdOrHexString(body.listingId)) {
    return res.status(400).json({ message: 'Invalid listing ID' });
  }

  const ratingText = typeof body.rating === 'string' ? body.rating.trim() : body.rating;
  const rating =
    typeof ratingText === 'number'
      ? ratingText
      : typeof ratingText === 'string' && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(ratingText)
        ? Number(ratingText)
        : NaN;
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ message: 'Rating must be a number between 1 and 5' });
  }
  if (typeof body.comment !== 'string') {
    return res.status(400).json({ message: 'Comment must be a string' });
  }
  const comment = body.comment.trim();
  if (!comment || comment.length > 1000) {
    return res.status(400).json({ message: 'Comment must be between 1 and 1000 characters' });
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  if (booking.guest.toString() !== req.user._id.toString()) {
    return res.status(403).json({ message: 'Not authorized' });
  }
  if (booking.status !== 'completed' || booking.paymentStatus !== 'paid') {
    return res.status(400).json({ message: 'Can only review completed stays' });
  }
  if (body.listingId && booking.listing.toString() !== body.listingId.toString()) {
    return res.status(400).json({ message: 'Booking does not belong to this listing' });
  }

  const listing = await Listing.findById(booking.listing);
  if (!listing) return res.status(404).json({ message: 'Listing not found' });

  const existing = await Review.findOne({ booking: booking._id });
  if (existing) {
    return res.status(409).json({ message: 'You already reviewed this booking' });
  }

  let review;
  try {
    review = await Review.create({
      listing: booking.listing,
      booking: booking._id,
      guest: req.user._id,
      rating,
      comment,
    });
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.booking) {
      return res.status(409).json({ message: 'You already reviewed this booking' });
    }
    throw error;
  }

  booking.reviewed = true;
  await booking.save();
  await recalculateListingRating(booking.listing);

  res.status(201).json(review);
});

const getListingReviews = asyncHandler(async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ message: 'Invalid listing ID' });
  }
  const reviews = await Review.find({ listing: req.params.id, isApproved: true })
    .populate('guest', 'name avatar')
    .sort('-createdAt');
  res.json(reviews);
});

export { createReview, getListingReviews };