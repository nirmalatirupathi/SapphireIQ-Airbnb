import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    listing: { type: mongoose.Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true },
    guest: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true, maxLength: 1000 },
    isReported: { type: Boolean, default: false },
    isApproved: { type: Boolean, default: true },
    moderationRevision: { type: Number, select: false },
  },
  { timestamps: true, autoIndex: false }
);

reviewSchema.index(
  { booking: 1 },
  {
    name: 'booking_1_unique_objectid',
    unique: true,
    partialFilterExpression: { booking: { $type: 'objectId' } },
  }
);
reviewSchema.index({ listing: 1, isApproved: 1 });
reviewSchema.index({ createdAt: -1 }, { name: 'createdAt_admin_analytics_idx' });

export default mongoose.model('Review', reviewSchema);