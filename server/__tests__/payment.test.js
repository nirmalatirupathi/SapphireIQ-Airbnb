import { jest } from '@jest/globals';
import Stripe from 'stripe';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const WEBHOOK_SECRET = 'whsec_phase4_test_signing_secret';
const signingClient = new Stripe('sk_test_phase4_signing_only');
process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;

const stripeMock = {
  checkout: {
    sessions: {
      create: jest.fn(),
      retrieve: jest.fn(),
    },
  },
  refunds: {
    create: jest.fn(),
  },
  webhooks: {
    constructEvent: (body, signature, secret) =>
      signingClient.webhooks.constructEvent(body, signature, secret),
  },
};

await jest.unstable_mockModule('../config/stripe.js', () => ({
  stripe: stripeMock,
  FRONTEND_URL: 'http://localhost:5173',
}));

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { default: Listing } = await import('../models/Listing.js');
const { default: Booking } = await import('../models/Booking.js');
const { default: BookingNight } = await import('../models/BookingNight.js');
const { default: Payment } = await import('../models/Payment.js');
const { default: StripeWebhookEvent } = await import('../models/StripeWebhookEvent.js');

let mongoServer;
let fixtureSequence = 0;

const dateInUtc = (daysFromToday) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date;
};

const tokenFor = (user) =>
  jwt.sign(
    { id: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

const createFixture = async ({
  bookingStatus = 'pending',
  paymentStatus = 'unpaid',
  paymentRecordStatus = 'pending',
  withPaymentIntent = true,
  currency = 'usd',
} = {}) => {
  fixtureSequence += 1;
  const guest = await User.create({
    name: 'Payment Test Guest',
    email: `payment-guest-${fixtureSequence}@example.com`,
    password: 'secure-password',
  });
  const host = await User.create({
    name: 'Payment Test Host',
    email: `payment-host-${fixtureSequence}@example.com`,
    password: 'secure-password',
    role: 'host',
    isHost: true,
  });
  const listing = await Listing.create({
    host: host._id,
    title: 'Payment Test Stay',
    description: 'A payment integration test listing.',
    propertyType: 'apartment',
    address: '4 Payment Street',
    city: 'Test City',
    country: 'Test Country',
    pricePerNight: 100,
    currency,
    cleaningFee: 20,
    serviceFee: 10,
    capacity: 4,
    bedrooms: 2,
    bathrooms: 1,
    isAvailable: true,
    isApproved: true,
  });
  const checkIn = dateInUtc(10);
  const checkOut = dateInUtc(12);
  const sessionId = `cs_test_phase4_${fixtureSequence}`;
  const paymentIntentId = withPaymentIntent
    ? `pi_test_phase4_${fixtureSequence}`
    : undefined;
  const booking = await Booking.create({
    listing: listing._id,
    guest: guest._id,
    checkIn,
    checkOut,
    guests: 2,
    nights: 2,
    pricePerNight: 100,
    subtotal: 200,
    cleaningFee: 20,
    serviceFee: 10,
    totalPrice: 230,
    currency,
    status: bookingStatus,
    paymentStatus,
    stripeSessionId: sessionId,
    stripePaymentIntentId: paymentIntentId || '',
  });
  const payment = await Payment.create({
    booking: booking._id,
    user: guest._id,
    amount: 230,
    currency,
    status: paymentRecordStatus,
    stripeSessionId: sessionId,
    stripePaymentIntentId: paymentIntentId,
  });
  await BookingNight.insertMany([
    { listing: listing._id, booking: booking._id, night: checkIn },
    {
      listing: listing._id,
      booking: booking._id,
      night: new Date(checkIn.getTime() + 24 * 60 * 60 * 1000),
    },
  ]);
  return { guest, host, listing, booking, payment, sessionId, paymentIntentId };
};

const sessionFor = (fixture, values = {}) => ({
  id: fixture.sessionId,
  object: 'checkout.session',
  mode: 'payment',
  payment_status: 'paid',
  amount_total: 23000,
  currency: fixture.booking.currency,
  payment_intent: fixture.paymentIntentId,
  metadata: {
    bookingId: fixture.booking._id.toString(),
    userId: fixture.guest._id.toString(),
  },
  ...values,
});

const signedWebhook = (type, object, eventId = `evt_${type}_${fixtureSequence}`) => {
  const payload = JSON.stringify({
    id: eventId,
    object: 'event',
    api_version: '2024-12-18.acacia',
    created: Math.floor(Date.now() / 1000),
    data: { object },
    livemode: false,
    pending_webhooks: 1,
    type,
  });
  const signature = signingClient.webhooks.generateTestHeaderString({
    payload,
    secret: WEBHOOK_SECRET,
  });
  return request(app)
    .post('/api/payment/webhook')
    .set('Content-Type', 'application/json')
    .set('Stripe-Signature', signature)
    .send(payload);
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    Booking.createIndexes(),
    BookingNight.createIndexes(),
    Payment.createIndexes(),
    StripeWebhookEvent.createIndexes(),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  fixtureSequence = 0;
  stripeMock.checkout.sessions.create.mockReset();
  stripeMock.checkout.sessions.retrieve.mockReset();
  stripeMock.refunds.create.mockReset().mockResolvedValue({
    id: 're_test_phase4',
    status: 'succeeded',
  });
  await Promise.all([
    StripeWebhookEvent.deleteMany({}),
    BookingNight.deleteMany({}),
    Payment.deleteMany({}),
    Booking.deleteMany({}),
    Listing.deleteMany({}),
    User.deleteMany({}),
  ]);
});

describe('payment verification ownership', () => {
  test('verification requires the authenticated booking owner and matching stored session', async () => {
    const fixture = await createFixture();
    const otherGuest = await User.create({
      name: 'Other Guest',
      email: 'other-payment-guest@example.com',
      password: 'secure-password',
    });
    stripeMock.checkout.sessions.retrieve.mockResolvedValue(
      sessionFor(fixture)
    );

    const authorized = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .send({
        bookingId: fixture.booking._id.toString(),
        sessionId: fixture.sessionId,
      });
    const wrongOwner = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(otherGuest)}`)
      .send({
        bookingId: fixture.booking._id.toString(),
        sessionId: fixture.sessionId,
      });
    const wrongSession = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .send({
        bookingId: fixture.booking._id.toString(),
        sessionId: 'cs_test_wrong',
      });

    expect(authorized.status).toBe(200);
    expect(authorized.body.paid).toBe(false);
    expect(wrongOwner.status).toBe(404);
    expect(wrongSession.status).toBe(404);
    expect(stripeMock.checkout.sessions.retrieve).toHaveBeenCalledTimes(1);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('unpaid');
  });

  test('verification reports paid only after the verified webhook updates the booking', async () => {
    const fixture = await createFixture();
    stripeMock.checkout.sessions.retrieve.mockResolvedValue(
      sessionFor(fixture)
    );

    const response = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .send({
        bookingId: fixture.booking._id.toString(),
        sessionId: fixture.sessionId,
      });

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('paid');
    expect(response.body.paid).toBe(false);
  });

  test('verification continues to report payment as paid after booking completion', async () => {
    const fixture = await createFixture({
      bookingStatus: 'completed',
      paymentStatus: 'paid',
      paymentRecordStatus: 'succeeded',
    });
    stripeMock.checkout.sessions.retrieve.mockResolvedValue(sessionFor(fixture));

    const response = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .send({
        bookingId: fixture.booking._id.toString(),
        sessionId: fixture.sessionId,
      });

    expect(response.status).toBe(200);
    expect(response.body.paid).toBe(true);
    expect(response.body.status).toBe('paid');
  });

  test('verification rejects session metadata that belongs to another booking', async () => {
    const fixture = await createFixture();
    stripeMock.checkout.sessions.retrieve.mockResolvedValue(
      sessionFor(fixture, {
        metadata: {
          bookingId: new mongoose.Types.ObjectId().toString(),
          userId: fixture.guest._id.toString(),
        },
      })
    );

    const response = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .send({
        bookingId: fixture.booking._id.toString(),
        sessionId: fixture.sessionId,
      });

    expect(response.status).toBe(404);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('unpaid');
  });

  test('verification rejects a session with a mismatched currency or amount', async () => {
    const fixture = await createFixture();
    const wrongCurrency = sessionFor(fixture, { currency: 'eur' });
    const wrongAmount = sessionFor(fixture, { amount_total: 1 });
    stripeMock.checkout.sessions.retrieve
      .mockResolvedValueOnce(wrongCurrency)
      .mockResolvedValueOnce(wrongAmount);

    const currencyResponse = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .send({ bookingId: fixture.booking._id.toString(), sessionId: fixture.sessionId });
    const amountResponse = await request(app)
      .post('/api/payment/verify')
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .send({ bookingId: fixture.booking._id.toString(), sessionId: fixture.sessionId });

    expect(currencyResponse.status).toBe(404);
    expect(amountResponse.status).toBe(404);
  });
});

describe('verified Stripe webhook events', () => {
  test('rejects invalid signatures without changing payment state', async () => {
    const fixture = await createFixture();
    const response = await request(app)
      .post('/api/payment/webhook')
      .set('Content-Type', 'application/json')
      .set('Stripe-Signature', 'invalid')
      .send(JSON.stringify({ type: 'checkout.session.completed' }));

    expect(response.status).toBe(400);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('unpaid');
    expect(await StripeWebhookEvent.countDocuments()).toBe(0);
  });

  test('valid paid completion confirms only the matching booking and payment', async () => {
    const fixture = await createFixture();
    const response = await signedWebhook(
      'checkout.session.completed',
      sessionFor(fixture),
      'evt_paid_completion'
    );
    const booking = await Booking.findById(fixture.booking._id);
    const payment = await Payment.findById(fixture.payment._id);

    expect(response.status).toBe(200);
    expect(booking.status).toBe('confirmed');
    expect(booking.paymentStatus).toBe('paid');
    expect(payment.status).toBe('succeeded');
    expect(booking.stripePaymentIntentId).toBe(fixture.paymentIntentId);
  });

  test('paid webhook validates booking currency and amount before confirmation', async () => {
    const fixture = await createFixture({ currency: 'inr' });
    const response = await signedWebhook(
      'checkout.session.completed',
      sessionFor(fixture),
      'evt_inr_paid'
    );

    expect(response.status).toBe(200);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('paid');
    expect((await Payment.findById(fixture.payment._id)).currency).toBe('inr');
  });

  test('a paid webhook for an already completed booking does not trigger a refund', async () => {
    const fixture = await createFixture({
      bookingStatus: 'completed',
      paymentStatus: 'paid',
      paymentRecordStatus: 'succeeded',
    });

    const response = await signedWebhook(
      'checkout.session.completed',
      sessionFor(fixture),
      'evt_paid_completed_booking'
    );

    expect(response.status).toBe(200);
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
    expect(await Booking.findById(fixture.booking._id)).toMatchObject({
      status: 'completed',
      paymentStatus: 'paid',
    });
    expect((await Payment.findById(fixture.payment._id)).status).toBe('succeeded');
  });

  test('completed but unpaid Checkout sessions do not confirm bookings', async () => {
    const fixture = await createFixture();
    const response = await signedWebhook(
      'checkout.session.completed',
      sessionFor(fixture, { payment_status: 'unpaid' }),
      'evt_checkout_unpaid'
    );

    expect(response.status).toBe(200);
    expect((await Booking.findById(fixture.booking._id)).status).toBe('pending');
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('unpaid');
  });

  test('async success confirms a booking and duplicate delivery is idempotent', async () => {
    const fixture = await createFixture();
    const eventId = 'evt_async_success_duplicate';
    const first = await signedWebhook(
      'checkout.session.async_payment_succeeded',
      sessionFor(fixture),
      eventId
    );
    const duplicate = await signedWebhook(
      'checkout.session.async_payment_succeeded',
      sessionFor(fixture),
      eventId
    );

    expect(first.status).toBe(200);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.duplicate).toBe(true);
    expect(await Payment.countDocuments({ booking: fixture.booking._id })).toBe(1);
    expect(await StripeWebhookEvent.countDocuments({ eventId })).toBe(1);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('paid');
  });

  test('session identity mismatch is ignored without confirming the booking', async () => {
    const fixture = await createFixture();
    const response = await signedWebhook(
      'checkout.session.completed',
      sessionFor(fixture, { id: 'cs_test_unrelated' }),
      'evt_wrong_session'
    );

    expect(response.status).toBe(200);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('unpaid');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('pending');
  });

  test.each([
    ['checkout.session.async_payment_failed', 'failed'],
    ['checkout.session.expired', 'expired'],
  ])('%s releases reserved nights and records %s', async (eventType, status) => {
    const fixture = await createFixture();
    const response = await signedWebhook(
      eventType,
      sessionFor(fixture, { payment_status: 'unpaid' }),
      `evt_${status}`
    );
    const booking = await Booking.findById(fixture.booking._id);
    const payment = await Payment.findById(fixture.payment._id);

    expect(response.status).toBe(200);
    expect(booking.status).toBe('cancelled');
    expect(booking.paymentStatus).toBe(status);
    expect(payment.status).toBe(status);
    expect(await BookingNight.countDocuments({ booking: fixture.booking._id })).toBe(0);
  });

  test('payment intent cancellation records the outcome and releases reserved nights', async () => {
    const fixture = await createFixture();
    const intent = {
      id: fixture.paymentIntentId,
      object: 'payment_intent',
      amount: 23000,
      currency: fixture.booking.currency,
      metadata: {
        bookingId: fixture.booking._id.toString(),
        userId: fixture.guest._id.toString(),
      },
    };
    const response = await signedWebhook(
      'payment_intent.canceled',
      intent,
      'evt_payment_intent_cancelled'
    );

    expect(response.status).toBe(200);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('cancelled');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('cancelled');
    expect(await BookingNight.countDocuments({ booking: fixture.booking._id })).toBe(0);
  });

  test('full refund webhook confirms the refund and cancels the booking', async () => {
    const fixture = await createFixture({
      bookingStatus: 'confirmed',
      paymentStatus: 'refund_pending',
      paymentRecordStatus: 'refund_pending',
    });
    const response = await signedWebhook(
      'charge.refunded',
      {
        id: 'ch_test_refunded',
        object: 'charge',
        payment_intent: fixture.paymentIntentId,
        amount: 23000,
        amount_refunded: 23000,
        currency: fixture.booking.currency,
      },
      'evt_charge_refunded'
    );

    expect(response.status).toBe(200);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('refunded');
    expect((await Booking.findById(fixture.booking._id)).status).toBe('cancelled');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('refunded');
    expect(await BookingNight.countDocuments({ booking: fixture.booking._id })).toBe(0);
  });

  test('a late successful payment for a cancelled booking is refunded idempotently', async () => {
    const fixture = await createFixture({
      bookingStatus: 'cancelled',
      paymentStatus: 'expired',
      paymentRecordStatus: 'expired',
    });
    const response = await signedWebhook(
      'checkout.session.async_payment_succeeded',
      sessionFor(fixture),
      'evt_late_payment'
    );

    expect(response.status).toBe(200);
    expect(stripeMock.refunds.create).toHaveBeenCalledWith(
      { payment_intent: fixture.paymentIntentId },
      { idempotencyKey: `stripe-payment-refund-${fixture.sessionId}` }
    );
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('refunded');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('refunded');
  });

  test('cancellation and a paid webhook share an idempotent refund during a race', async () => {
    const fixture = await createFixture({
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentRecordStatus: 'succeeded',
    });
    let firstRefundStarted;
    let secondRefundStarted;
    const firstStarted = new Promise((resolve) => { firstRefundStarted = resolve; });
    const secondStarted = new Promise((resolve) => { secondRefundStarted = resolve; });
    let releaseRefund;
    const refundResult = new Promise((resolve) => { releaseRefund = resolve; });
    let refundCalls = 0;
    stripeMock.refunds.create.mockImplementation(() => {
      refundCalls += 1;
      if (refundCalls === 1) firstRefundStarted();
      if (refundCalls === 2) secondRefundStarted();
      return refundResult;
    });

    const cancellation = request(app)
      .put(`/api/bookings/${fixture.booking._id}/cancel`)
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`)
      .then((response) => response);
    await firstStarted;

    const webhook = signedWebhook(
      'checkout.session.async_payment_succeeded',
      sessionFor(fixture),
      'evt_payment_cancellation_race'
    ).then((response) => response);
    await secondStarted;

    releaseRefund({ id: 're_test_race', status: 'succeeded' });
    const [cancellationResponse, webhookResponse] = await Promise.all([cancellation, webhook]);

    expect(cancellationResponse.status).toBe(200);
    expect(webhookResponse.status).toBe(200);
    expect(stripeMock.refunds.create).toHaveBeenCalledTimes(2);
    expect(stripeMock.refunds.create.mock.calls[0][1]).toEqual({
      idempotencyKey: `stripe-payment-refund-${fixture.sessionId}`,
    });
    expect(stripeMock.refunds.create.mock.calls[1][1]).toEqual({
      idempotencyKey: `stripe-payment-refund-${fixture.sessionId}`,
    });
    expect((await Booking.findById(fixture.booking._id)).status).toBe('cancelled');
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('refunded');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('refunded');
  });

  test('a failed webhook attempt can be retried and completed', async () => {
    const fixture = await createFixture({
      bookingStatus: 'cancelled',
      paymentStatus: 'expired',
      paymentRecordStatus: 'expired',
    });
    stripeMock.refunds.create
      .mockRejectedValueOnce(new Error('Temporary Stripe failure'))
      .mockResolvedValueOnce({ id: 're_test_retry', status: 'succeeded' });
    const eventId = 'evt_late_payment_retry';

    const first = await signedWebhook(
      'checkout.session.async_payment_succeeded',
      sessionFor(fixture),
      eventId
    );
    const retry = await signedWebhook(
      'checkout.session.async_payment_succeeded',
      sessionFor(fixture),
      eventId
    );
    const event = await StripeWebhookEvent.findOne({ eventId });

    expect(first.status).toBe(500);
    expect(retry.status).toBe(200);
    expect(event.status).toBe('processed');
    expect(event.attempts).toBe(2);
    expect((await Payment.findById(fixture.payment._id)).status).toBe('refunded');
  });
});

describe('booking cancellation refunds', () => {
  test('paid cancellation requests an idempotent Stripe refund before marking the booking refunded', async () => {
    const fixture = await createFixture({
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentRecordStatus: 'succeeded',
    });

    const response = await request(app)
      .put(`/api/bookings/${fixture.booking._id}/cancel`)
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`);
    const booking = await Booking.findById(fixture.booking._id);
    const payment = await Payment.findById(fixture.payment._id);

    expect(response.status).toBe(200);
    expect(stripeMock.refunds.create).toHaveBeenCalledWith(
      { payment_intent: fixture.paymentIntentId },
      { idempotencyKey: `stripe-payment-refund-${fixture.sessionId}` }
    );
    expect(booking.status).toBe('cancelled');
    expect(booking.paymentStatus).toBe('refunded');
    expect(payment.status).toBe('refunded');
    expect(await BookingNight.countDocuments({ booking: fixture.booking._id })).toBe(0);
  });

  test('failed refund keeps cancellation blocked and can be retried', async () => {
    const fixture = await createFixture({
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentRecordStatus: 'succeeded',
    });
    stripeMock.refunds.create.mockRejectedValue(new Error('Stripe unavailable'));

    const response = await request(app)
      .put(`/api/bookings/${fixture.booking._id}/cancel`)
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`);

    expect(response.status).toBe(500);
    expect((await Booking.findById(fixture.booking._id)).status).toBe('cancelling');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('succeeded');
    expect(await BookingNight.countDocuments({ booking: fixture.booking._id })).toBe(2);

    stripeMock.refunds.create.mockReset().mockResolvedValue({
      id: 're_test_retry_cancel',
      status: 'succeeded',
    });
    const retry = await request(app)
      .put(`/api/bookings/${fixture.booking._id}/cancel`)
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`);

    expect(retry.status).toBe(200);
    expect((await Booking.findById(fixture.booking._id)).paymentStatus).toBe('refunded');
    expect(await BookingNight.countDocuments({ booking: fixture.booking._id })).toBe(0);
  });

  test('paid booking without a payment intent is not falsely marked refunded', async () => {
    const fixture = await createFixture({
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentRecordStatus: 'succeeded',
      withPaymentIntent: false,
    });

    const response = await request(app)
      .put(`/api/bookings/${fixture.booking._id}/cancel`)
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`);

    expect(response.status).toBe(409);
    expect((await Booking.findById(fixture.booking._id)).status).toBe('confirmed');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('succeeded');
    expect(stripeMock.refunds.create).not.toHaveBeenCalled();
  });

  test('pending Stripe refunds are reported as processing until the webhook confirms them', async () => {
    const fixture = await createFixture({
      bookingStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentRecordStatus: 'succeeded',
    });
    stripeMock.refunds.create.mockResolvedValue({
      id: 're_test_pending',
      status: 'pending',
    });

    const response = await request(app)
      .put(`/api/bookings/${fixture.booking._id}/cancel`)
      .set('Authorization', `Bearer ${tokenFor(fixture.guest)}`);

    expect(response.status).toBe(200);
    expect(response.body.booking.paymentStatus).toBe('refund_pending');
    expect((await Payment.findById(fixture.payment._id)).status).toBe('refund_pending');
  });
});
