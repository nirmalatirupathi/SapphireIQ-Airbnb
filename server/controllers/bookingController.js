import { asyncHandler } from '../middleware/errorHandler.js';
import Booking from '../models/Booking.js';
import BookingNight from '../models/BookingNight.js';
import Listing from '../models/Listing.js';
import Payment from '../models/Payment.js';
import { stripe, FRONTEND_URL } from '../config/stripe.js';
import { sendEmail } from '../config/email.js';
import {
  getUtcNights,
  parseGuestCount,
  validateBookingDateRange,
} from '../utils/bookingDates.js';
import {
  calculatePriceBreakdown,
  isSupportedCurrency,
  toMinorUnits,
} from '../utils/money.js';

const hasDuplicateKeyError = (error) =>
  error.code === 11000 ||
  error.writeErrors?.some((writeError) => writeError.code === 11000);

const findBookingConflict = async (listingId, checkInDate, checkOutDate) => {
  const [existingBooking, reservedNight] = await Promise.all([
    Booking.findOne({
      listing: listingId,
      status: { $in: ['pending', 'confirmed', 'cancelling'] },
      checkIn: { $lt: checkOutDate },
      checkOut: { $gt: checkInDate },
    }),
    BookingNight.findOne({
      listing: listingId,
      night: { $gte: checkInDate, $lt: checkOutDate },
    }),
  ]);

  return Boolean(existingBooking || reservedNight);
};

const getAvailability = asyncHandler(async (req, res) => {
  const { checkIn, checkOut } = req.query;
  const dateRange = validateBookingDateRange(checkIn, checkOut);
  if (dateRange.error) {
    return res.status(400).json({ message: dateRange.error });
  }

  const listing = await Listing.findById(req.params.listingId);
  if (!listing) return res.status(404).json({ message: 'Listing not found' });

  const listingCanBeBooked =
    listing.isAvailable && !listing.isSuspended && listing.isApproved;
  const hasConflict = listingCanBeBooked
    ? await findBookingConflict(
        listing._id,
        dateRange.checkInDate,
        dateRange.checkOutDate
      )
    : true;

  res.json({
    available: !hasConflict,
    checkIn: dateRange.checkInDate.toISOString().slice(0, 10),
    checkOut: dateRange.checkOutDate.toISOString().slice(0, 10),
  });
});

const createBooking = asyncHandler(async (req, res) => {
  const { listingId, checkIn, checkOut, guests } = req.body;
  const guestCount = parseGuestCount(guests);
  if (!guestCount) {
    return res.status(400).json({ message: 'Guests must be a positive whole number' });
  }

  const dateRange = validateBookingDateRange(checkIn, checkOut);
  if (dateRange.error) {
    return res.status(400).json({ message: dateRange.error });
  }

  const listing = await Listing.findById(listingId);
  if (!listing) {
    return res.status(404).json({ message: 'Listing not found' });
  }
  if (!listing.isAvailable || listing.isSuspended || !listing.isApproved) {
    return res.status(400).json({ message: 'Listing is not available for booking' });
  }
  if (!stripe) {
    return res.status(503).json({ message: 'Payments are currently unavailable' });
  }
  if (guestCount > listing.capacity) {
    return res.status(400).json({ message: 'Exceeds guest capacity' });
  }

  const { checkInDate, checkOutDate, nights } = dateRange;
  if (await findBookingConflict(listingId, checkInDate, checkOutDate)) {
    return res.status(409).json({ message: 'Dates are not available' });
  }

  const currency = listing.currency || 'usd';
  if (!isSupportedCurrency(currency)) {
    return res.status(400).json({ message: 'This listing uses an unsupported payment currency' });
  }
  const price = calculatePriceBreakdown({
    pricePerNight: listing.pricePerNight,
    nights,
    cleaningFee: listing.cleaningFee || 0,
    serviceFee: listing.serviceFee || 0,
    currency,
  });
  if (!price) {
    return res.status(400).json({ message: 'Listing price is invalid for its currency' });
  }

  const booking = new Booking({
    listing: listingId,
    guest: req.user._id,
    checkIn: checkInDate,
    checkOut: checkOutDate,
    guests: guestCount,
    nights,
    pricePerNight: price.pricePerNight,
    subtotal: price.subtotal,
    cleaningFee: price.cleaningFee,
    serviceFee: price.serviceFee,
    totalPrice: price.totalPrice,
    currency,
    status: 'pending',
    paymentStatus: 'unpaid',
  });
  await booking.save();

  try {
    await BookingNight.insertMany(
      getUtcNights(checkInDate, nights).map((night) => ({
        listing: listingId,
        booking: booking._id,
        night,
      }))
    );
  } catch (error) {
    await BookingNight.deleteMany({ booking: booking._id });
    await Booking.deleteOne({ _id: booking._id });
    if (hasDuplicateKeyError(error)) {
      return res.status(409).json({ message: 'Dates are not available' });
    }
    throw error;
  }

  let session;
  try {
    session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [
        {
          price_data: {
            currency,
            product_data: {
              name: listing.title,
              description: `${nights} night(s) at ${listing.address}, ${listing.city}`,
            },
            unit_amount: price.totalMinor,
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: `${FRONTEND_URL}/booking-confirmation?session_id={CHECKOUT_SESSION_ID}&booking_id=${booking._id}`,
      cancel_url: `${FRONTEND_URL}/listing/${listingId}`,
      metadata: {
        bookingId: booking._id.toString(),
        userId: req.user._id.toString(),
      },
      payment_intent_data: {
        metadata: {
          bookingId: booking._id.toString(),
          userId: req.user._id.toString(),
        },
      },
    }, {
      idempotencyKey: `booking-checkout-${booking._id}`,
    });
  } catch (error) {
    const compensation = await Booking.updateOne(
      {
        _id: booking._id,
        status: { $in: ['pending', 'confirmed'] },
        paymentStatus: { $ne: 'paid' },
      },
      { $set: { status: 'cancelled', paymentStatus: 'failed' } }
    );
    if (compensation.modifiedCount) {
      await BookingNight.deleteMany({ booking: booking._id });
    }
    if (error.code === 'currency_not_supported') {
      return res.status(400).json({
        message: 'This listing currency is not supported for Stripe payments',
      });
    }
    throw error;
  }

  booking.stripeSessionId = session.id;
  await booking.save();

  let payment = await Payment.findOne({ stripeSessionId: session.id });
  if (payment && payment.booking.toString() !== booking._id.toString()) {
    throw new Error('Stripe session is already linked to another booking');
  }
  if (!payment) {
    try {
      payment = await Payment.create({
        booking: booking._id,
        user: req.user._id,
        amount: price.totalPrice,
        currency,
        status: 'pending',
        stripeSessionId: session.id,
        stripePaymentIntentId:
          typeof session.payment_intent === 'string'
            ? session.payment_intent
            : session.payment_intent?.id,
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      payment = await Payment.findOne({ stripeSessionId: session.id });
      if (!payment || payment.booking.toString() !== booking._id.toString()) {
        throw error;
      }
    }
  }

  res.json({ sessionId: session.id, url: session.url, bookingId: booking._id });
});

const getMyBookings = asyncHandler(async (req, res) => {
  const { status } = req.query;
  const query = { guest: req.user._id };
  if (status) query.status = status;
  const bookings = await Booking.find(query)
    .populate('listing', 'title images coverImage address city pricePerNight currency')
    .sort('-createdAt');
  res.json(bookings);
});

const getBookingById = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(req.params.id)
    .populate('listing')
    .populate('guest', 'name email avatar');
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  if (
    booking.guest._id.toString() !== req.user._id.toString() &&
    req.user.role !== 'admin'
  ) {
    return res.status(403).json({ message: 'Not authorized' });
  }
  res.json(booking);
});

const cancelBooking = asyncHandler(async (req, res) => {
  let booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ message: 'Booking not found' });
  if (booking.guest.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Not authorized' });
  }

  const originalStatus = booking.status;
  if (['pending', 'confirmed'].includes(booking.status)) {
    const claimed = await Booking.findOneAndUpdate(
      { _id: booking._id, status: { $in: ['pending', 'confirmed'] } },
      {
        $set: {
          status: 'cancelling',
          cancelledAt: new Date(),
          cancelledBy: req.user.role === 'admin' ? 'admin' : 'guest',
        },
      },
      { new: true }
    );
    if (claimed) {
      booking = claimed;
    } else {
      booking = await Booking.findById(req.params.id);
    }
  }
  if (!booking || !['cancelling'].includes(booking.status)) {
    return res.status(400).json({ message: 'Booking cannot be cancelled' });
  }

  let payments = await Payment.find({ booking: booking._id }).sort('-createdAt');
  let payment = payments.find((item) =>
    ['succeeded', 'refund_pending', 'refunded'].includes(item.status)
  );
  let nextPaymentStatus = booking.paymentStatus;

  if (
    ['succeeded', 'refund_pending', 'refunded'].includes(payment?.status) ||
    booking.paymentStatus === 'paid'
  ) {
    if (!payment?.stripePaymentIntentId) {
      if (originalStatus !== 'cancelling') {
        await Booking.updateOne(
          { _id: booking._id, status: 'cancelling' },
          { $set: { status: originalStatus, cancelledAt: null, cancelledBy: '' } }
        );
      }
      return res.status(409).json({
        message: 'A paid booking cannot be cancelled without its payment intent',
      });
    }
    if (payment.status === 'succeeded') {
      if (!stripe) {
        return res.status(503).json({ message: 'Payments are currently unavailable' });
      }
      const refund = await stripe.refunds.create(
        { payment_intent: payment.stripePaymentIntentId },
        {
          idempotencyKey: `stripe-payment-refund-${payment.stripeSessionId || booking._id}`,
        }
      );
      if (!['succeeded', 'pending'].includes(refund.status)) {
        throw new Error('Stripe did not accept the cancellation refund');
      }
      await Payment.updateOne(
        { _id: payment._id, status: 'succeeded' },
        {
          $set: {
            status: refund.status === 'succeeded' ? 'refunded' : 'refund_pending',
            stripeRefundId: refund.id,
          },
        }
      );
      payment = await Payment.findById(payment._id);
    }
    nextPaymentStatus = payment?.status || booking.paymentStatus;
  } else {
    const pendingPayment = payments.find((item) => item.status === 'pending');
    if (pendingPayment) {
      await Payment.updateOne(
        { _id: pendingPayment._id, status: 'pending' },
        { $set: { status: 'cancelled' } }
      );
    }
    payments = await Payment.find({ booking: booking._id }).sort('-createdAt');
    payment = payments.find((item) =>
      ['succeeded', 'refund_pending', 'refunded'].includes(item.status)
    );
    if (payment?.status === 'succeeded') {
      if (!stripe) {
        return res.status(503).json({ message: 'Payments are currently unavailable' });
      }
      const refund = await stripe.refunds.create(
        { payment_intent: payment.stripePaymentIntentId },
        {
          idempotencyKey: `stripe-payment-refund-${payment.stripeSessionId || booking._id}`,
        }
      );
      if (!['succeeded', 'pending'].includes(refund.status)) {
        throw new Error('Stripe did not accept the cancellation refund');
      }
      await Payment.updateOne(
        { _id: payment._id, status: 'succeeded' },
        {
          $set: {
            status: refund.status === 'succeeded' ? 'refunded' : 'refund_pending',
            stripeRefundId: refund.id,
          },
        }
      );
      payment = await Payment.findById(payment._id);
    }
    if (payment) {
      nextPaymentStatus = payment.status;
    } else if (booking.paymentStatus === 'unpaid') {
      nextPaymentStatus = 'cancelled';
    }
  }

  const cancelledBooking = await Booking.findOneAndUpdate(
    { _id: booking._id, status: 'cancelling' },
    { $set: { status: 'cancelled', paymentStatus: nextPaymentStatus } },
    { new: true }
  );
  booking = cancelledBooking || await Booking.findById(booking._id);
  if (!booking || booking.status !== 'cancelled') {
    return res.status(409).json({ message: 'Booking cancellation is still processing' });
  }
  await BookingNight.deleteMany({ booking: booking._id });
  await booking.populate('listing');

  res.json({ message: 'Booking cancelled', booking });
});

export {
  createBooking,
  getAvailability,
  getMyBookings,
  getBookingById,
  cancelBooking,
};