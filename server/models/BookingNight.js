import mongoose from 'mongoose';

const bookingNightSchema = new mongoose.Schema(
  {
    listing: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Listing',
      required: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
    },
    night: { type: Date, required: true },
  },
  { timestamps: true }
);

bookingNightSchema.index({ listing: 1, night: 1 }, { unique: true });
bookingNightSchema.index({ booking: 1 });

export default mongoose.model('BookingNight', bookingNightSchema);
