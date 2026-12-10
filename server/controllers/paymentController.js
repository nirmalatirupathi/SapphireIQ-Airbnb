import mongoose from 'mongoose';
import { asyncHandler } from '../middleware/errorHandler.js';
import { stripe } from '../config/stripe.js';
import Booking from '../models/Booking.js';
import BookingNight from '../models/BookingNight.js';
import Payment from '../models/Payment.js';
import StripeWebhookEvent from '../models/StripeWebhookEvent.js';
import { isSupportedCurrency, toMinorUnits } from '../utils/money.js';

const WEBHOOK_LEASE_MILLISECONDS = 2 * 60 * 1000;
const TERMINAL_PAYMENT_STATUSES = new Set([
  'failed',
  'expired',
  'cancelled',
]);

const stripeUnavailable = (res) =>
  res.status(503).json({ message: 'Payments are currently unavailable' });

const stripePaymentIntentId = (paymentIntent) =>
  typeof paymentIntent === 'string' ? paymentIntent : paymentIntent?.id;

const verifyPayment = asyncHandler(async (req, res) => {
  if (!stripe) return stripeUnavailable(res);

  const { bookingId, sessionId } = req.body;
  if (
    typeof bookingId !== 'string' ||
    !mongoose.isValidObjectId(bookingId) ||
    typeof sessionId !== 'string' ||
    !sessionId
  ) {
    return res.status(400).json({ message: 'Booking and session are required' });
  }

  const booking = await Booking.findById(bookingId);
  if (!booking || booking.guest.toString() !== req.user._id.toString()) {
    return res.status(404).json({ message: 'Booking not found' });
  }
  if (booking.stripeSessionId !== sessionId) {
    return res.status(404).json({ message: 'Payment session not found' });
  }

  const currency = booking.currency || 'usd';
  const amountMinor = toMinorUnits(booking.totalPrice, currency);
  if (!isSupportedCurrency(currency) || amountMinor === null) {
    return res.status(404).json({ message: 'Payment session not found' });
  }
  const session = await stripe.checkout.sessions.retrieve(booking.stripeSessionId);
  const sessionMatchesBooking =
    session.id === booking.stripeSessionId &&
    session.mode === 'payment' &&
    session.metadata?.bookingId === booking._id.toString() &&
    session.metadata?.userId === booking.guest.toString() &&
    session.amount_total === amountMinor &&
    typeof session.currency === 'string' &&
    session.currency.toLowerCase() === currency;

  if (!sessionMatchesBooking) {
    return res.status(404).json({ message: 'Payment session not found' });
  }

  res.json({
    paid: ['confirmed', 'completed'].includes(booking.status) &&
      booking.paymentStatus === 'paid',
    status: session.payment_status,
  });
});

const getBookingForSession = async (session) => {
  const bookingId = session.metadata?.bookingId;
  const userId = session.metadata?.userId;
  if (
    !mongoose.isValidObjectId(bookingId) ||
    !mongoose.isValidObjectId(userId) ||
    !session.id
  ) {
    return null;
  }

  const booking = await Booking.findById(bookingId);
  if (!booking) return null;
  const currency = booking.currency || 'usd';
  const amountMinor = toMinorUnits(booking.totalPrice, currency);
  if (
    !isSupportedCurrency(currency) ||
    amountMinor === null ||
    booking.guest.toString() !== userId ||
    (session.mode && session.mode !== 'payment') ||
    session.amount_total !== amountMinor ||
    typeof session.currency !== 'string' ||
    session.currency.toLowerCase() !== currency
  ) {
    return null;
  }

  if (!booking.stripeSessionId) {
    booking.stripeSessionId = session.id;
    await booking.save();
  } else if (booking.stripeSessionId !== session.id) {
    return null;
  }

  return booking;
};

const getOrCreatePayment = async (booking, session) => {
  let payment = await Payment.findOne({ stripeSessionId: session.id });
  if (payment) {
    if (payment.booking.toString() !== booking._id.toString()) {
      return null;
    }
    return payment;
  }

  try {
    return await Payment.create({
      booking: booking._id,
      user: booking.guest,
      amount: booking.totalPrice,
      currency: session.currency || booking.currency || 'usd',
      status: 'pending',
      stripeSessionId: session.id,
      stripePaymentIntentId: stripePaymentIntentId(session.payment_intent),
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    payment = await Payment.findOne({ stripeSessionId: session.id });
    return payment?.booking.toString() === booking._id.toString()
      ? payment
      : null;
  }
};

const updatePaymentFromSession = async (booking, session, status) => {
  const payment = await getOrCreatePayment(booking, session);
  if (!payment) return null;
  if (payment.status === 'refunded' || payment.status === 'refund_pending') {
    return payment;
  }
  if (status === 'pending' && payment.status !== 'pending') {
    return payment;
  }
  if (
    payment.status === 'succeeded' &&
    TERMINAL_PAYMENT_STATUSES.has(status)
  ) {
    return payment;
  }

  payment.status = status;
  payment.stripePaymentIntentId =
    stripePaymentIntentId(session.payment_intent) ||
    payment.stripePaymentIntentId;
  await payment.save();
  return payment;
};

const refundLatePayment = async (booking, payment, session) => {
  const intentId = stripePaymentIntentId(session.payment_intent);
  if (!intentId) throw new Error('Paid Stripe session has no payment intent');

  const refund = await stripe.refunds.create(
    { payment_intent: intentId },
    { idempotencyKey: `stripe-payment-refund-${payment.stripeSessionId || session.id}` }
  );
  if (!['succeeded', 'pending'].includes(refund.status)) {
    throw new Error('Stripe did not accept the late payment refund');
  }

  const paymentStatus = refund.status === 'succeeded' ? 'refunded' : 'refund_pending';
  await Payment.updateOne(
    { _id: payment._id, status: { $in: ['succeeded', 'refund_pending'] } },
    {
      $set: {
        status: paymentStatus,
        stripeRefundId: refund.id,
        stripePaymentIntentId: intentId,
      },
    }
  );
  await Booking.updateOne(
    {
      _id: booking._id,
      status: { $in: ['pending', 'confirmed', 'cancelling', 'cancelled', 'rejected'] },
      paymentStatus: { $ne: 'paid' },
    },
    {
      $set: {
        status: 'cancelled',
        paymentStatus,
        stripePaymentIntentId: intentId,
      },
    }
  );
  await BookingNight.deleteMany({ booking: booking._id });
};

const handleSessionPaid = async (session) => {
  const booking = await getBookingForSession(session);
  if (!booking) return;
  if (booking.status === 'completed' && booking.paymentStatus === 'paid') return;

  const payment = await updatePaymentFromSession(booking, session, 'succeeded');
  if (!payment) return;
  if (['refunded', 'refund_pending'].includes(payment.status)) {
    await Booking.updateOne(
      {
        _id: booking._id,
        status: { $in: ['pending', 'confirmed', 'cancelling', 'cancelled', 'rejected'] },
        paymentStatus: { $ne: 'paid' },
      },
      { $set: { status: 'cancelled', paymentStatus: payment.status } }
    );
    await BookingNight.deleteMany({ booking: booking._id });
    return;
  }

  const bookingCannotBeConfirmed =
    ['cancelling', 'cancelled', 'completed', 'rejected'].includes(booking.status) ||
    TERMINAL_PAYMENT_STATUSES.has(booking.paymentStatus);
  if (bookingCannotBeConfirmed) {
    await refundLatePayment(booking, payment, session);
    return;
  }

  const paymentIntentId = stripePaymentIntentId(session.payment_intent);
  const confirmed = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      status: { $in: ['pending', 'confirmed'] },
      paymentStatus: { $nin: [...TERMINAL_PAYMENT_STATUSES, 'refund_pending', 'refunded'] },
    },
    {
      $set: {
        status: 'confirmed',
        paymentStatus: 'paid',
        ...(paymentIntentId && { stripePaymentIntentId: paymentIntentId }),
      },
    },
    { new: true }
  );
  if (confirmed) return;

  const currentBooking = await Booking.findById(booking._id);
  if (
    currentBooking?.paymentStatus === 'paid' &&
    ['confirmed', 'completed'].includes(currentBooking.status)
  ) {
    return;
  }
  if (
    currentBooking &&
    ['cancelling', 'cancelled', 'completed', 'rejected'].includes(currentBooking.status)
  ) {
    await refundLatePayment(currentBooking, payment, session);
  }
};

const handleSessionTerminal = async (session, status) => {
  const booking = await getBookingForSession(session);
  if (!booking) return;
  if (booking.paymentStatus === 'paid') return;

  const payment = await updatePaymentFromSession(booking, session, status);
  if (!payment || ['succeeded', 'refunded', 'refund_pending'].includes(payment.status)) {
    return;
  }
  booking.paymentStatus = status;
  if (['pending', 'confirmed'].includes(booking.status)) {
    booking.status = 'cancelled';
  }
  await booking.save();
  await BookingNight.deleteMany({ booking: booking._id });
};

const getBookingForPaymentIntent = async (intent) => {
  const bookingId = intent.metadata?.bookingId;
  const userId = intent.metadata?.userId;
  if (
    !mongoose.isValidObjectId(bookingId) ||
    !mongoose.isValidObjectId(userId)
  ) {
    return null;
  }
  const booking = await Booking.findById(bookingId);
  const currency = booking?.currency || 'usd';
  const amountMinor = booking && toMinorUnits(booking.totalPrice, currency);
  if (
    !booking ||
    !isSupportedCurrency(currency) ||
    amountMinor === null ||
    intent.amount !== amountMinor ||
    typeof intent.currency !== 'string' ||
    intent.currency.toLowerCase() !== currency ||
    booking.guest.toString() !== userId ||
    (booking.stripePaymentIntentId &&
      booking.stripePaymentIntentId !== intent.id)
  ) {
    return null;
  }
  return booking;
};

const handlePaymentIntentTerminal = async (intent, status) => {
  const booking = await getBookingForPaymentIntent(intent);
  if (!booking || booking.paymentStatus === 'paid') return;

  let payment = await Payment.findOne({
    booking: booking._id,
    status: { $in: ['pending', 'failed', 'expired', 'cancelled'] },
    $or: [
      { stripePaymentIntentId: intent.id },
      { stripePaymentIntentId: { $in: [null, ''] } },
    ],
  }).sort('-createdAt');
  if (!payment) {
    if (await Payment.exists({ booking: booking._id })) return;
    payment = await Payment.create({
      booking: booking._id,
      user: booking.guest,
      amount: booking.totalPrice,
      currency: booking.currency || 'usd',
      status: 'pending',
      stripePaymentIntentId: intent.id,
    });
  }
  if (
    payment.status === 'succeeded' ||
    payment.status === 'refunded' ||
    payment.status === 'refund_pending'
  ) {
    return;
  }

  payment.status = status;
  payment.stripePaymentIntentId = intent.id;
  await payment.save();

  booking.paymentStatus = status;
  if (['pending', 'confirmed'].includes(booking.status)) {
    booking.status = 'cancelled';
  }
  await booking.save();
  await BookingNight.deleteMany({ booking: booking._id });
};

const handleChargeRefunded = async (charge) => {
  const intentId = stripePaymentIntentId(charge.payment_intent);
  if (!intentId) return;
  const payment = await Payment.findOne({ stripePaymentIntentId: intentId });
  if (!payment || payment.status === 'refunded') return;

  const booking = await Booking.findById(payment.booking);
  const currency = booking?.currency || payment.currency || 'usd';
  const amountMinor = booking && toMinorUnits(booking.totalPrice, currency);
  if (
    !booking ||
    !isSupportedCurrency(currency) ||
    amountMinor === null ||
    charge.amount !== amountMinor ||
    typeof charge.currency !== 'string' ||
    charge.currency.toLowerCase() !== currency
  ) return;
  const fullyRefunded = charge.amount_refunded >= charge.amount;
  payment.status = fullyRefunded ? 'refunded' : 'refund_pending';
  await payment.save();

  booking.paymentStatus = payment.status;
  if (fullyRefunded && ['pending', 'confirmed'].includes(booking.status)) {
    booking.status = 'cancelled';
    await BookingNight.deleteMany({ booking: booking._id });
  }
  await booking.save();
};

const processStripeEvent = async (event) => {
  const object = event.data?.object;
  if (!object) return;

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    if (object.payment_status === 'paid') {
      await handleSessionPaid(object);
    } else {
      const booking = await getBookingForSession(object);
      if (booking) await updatePaymentFromSession(booking, object, 'pending');
    }
    return;
  }

  if (event.type === 'checkout.session.async_payment_failed') {
    await handleSessionTerminal(object, 'failed');
    return;
  }
  if (event.type === 'checkout.session.expired') {
    await handleSessionTerminal(object, 'expired');
    return;
  }
  if (event.type === 'payment_intent.payment_failed') {
    await handlePaymentIntentTerminal(object, 'failed');
    return;
  }
  if (event.type === 'payment_intent.canceled') {
    await handlePaymentIntentTerminal(object, 'cancelled');
    return;
  }
  if (event.type === 'charge.refunded') {
    await handleChargeRefunded(object);
  }
};

const claimStripeEvent = async (event) => {
  let record;
  try {
    record = await StripeWebhookEvent.findOneAndUpdate(
      { eventId: event.id },
      {
        $setOnInsert: {
          eventId: event.id,
          eventType: event.type,
          objectId: event.data?.object?.id || '',
          status: 'received',
        },
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    record = await StripeWebhookEvent.findOne({ eventId: event.id });
    if (!record) throw error;
  }

  if (record.status === 'processed') return { processed: true };

  const now = new Date();
  const claimed = await StripeWebhookEvent.findOneAndUpdate(
    {
      _id: record._id,
      $or: [
        { status: { $in: ['received', 'failed'] } },
        { status: 'processing', leaseUntil: { $lte: now } },
      ],
    },
    {
      $set: {
        status: 'processing',
        leaseUntil: new Date(now.getTime() + WEBHOOK_LEASE_MILLISECONDS),
      },
      $inc: { attempts: 1 },
    },
    { new: true }
  );

  return claimed ? { record: claimed } : { processing: true };
};

const stripeWebhook = asyncHandler(async (req, res) => {
  if (!stripe) return stripeUnavailable(res);
  if (!Buffer.isBuffer(req.rawBody) || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(400).json({ message: 'Invalid Stripe webhook request' });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.rawBody,
      req.headers['stripe-signature'],
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch {
    return res.status(400).json({ message: 'Invalid Stripe webhook signature' });
  }

  const claim = await claimStripeEvent(event);
  if (claim.processed) return res.json({ received: true, duplicate: true });
  if (claim.processing) {
    return res.status(503).json({ message: 'Stripe event is being processed' });
  }

  try {
    await processStripeEvent(event);
    await StripeWebhookEvent.updateOne(
      { _id: claim.record._id, status: 'processing' },
      {
        $set: { status: 'processed', processedAt: new Date() },
        $unset: { leaseUntil: 1 },
      }
    );
    return res.json({ received: true });
  } catch (error) {
    await StripeWebhookEvent.updateOne(
      { _id: claim.record._id, status: 'processing' },
      { $set: { status: 'failed' }, $unset: { leaseUntil: 1 } }
    );
    throw error;
  }
});

export { verifyPayment, stripeWebhook };
