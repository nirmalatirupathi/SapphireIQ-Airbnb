import Booking from '../models/Booking.js';

export const completeEligibleBookings = async (now = new Date()) => {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
    throw new TypeError('A valid completion reference date is required');
  }

  const checkoutCutoff = new Date(now);
  checkoutCutoff.setUTCHours(0, 0, 0, 0);

  const result = await Booking.updateMany(
    {
      status: 'confirmed',
      paymentStatus: 'paid',
      checkOut: { $lt: checkoutCutoff },
    },
    { $set: { status: 'completed' } }
  );

  return result.modifiedCount;
};
