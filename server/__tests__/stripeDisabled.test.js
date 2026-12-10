import { jest } from '@jest/globals';
import request from 'supertest';

jest.unstable_mockModule('../middleware/auth.js', () => ({
  generateToken: jest.fn(),
  protect: (req, res, next) => {
    req.user = { _id: '64b000000000000000000001' };
    next();
  },
  optionalProtect: (req, res, next) => next(),
}));

jest.unstable_mockModule('../models/Listing.js', () => ({
  default: {
    findById: jest.fn().mockResolvedValue({
      _id: '64b000000000000000000002',
      title: 'Test Stay',
      address: '1 Test Street',
      city: 'Test City',
      isAvailable: true,
      isSuspended: false,
      isApproved: true,
      capacity: 2,
      pricePerNight: 100,
      cleaningFee: 0,
      serviceFee: 0,
    }),
  },
}));

const { default: app } = await import('../app.js');
const { stripe } = await import('../config/stripe.js');

const dateOnly = (daysFromToday) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
};

describe('Stripe-disabled endpoints', () => {
  test('does not create a Stripe client', () => {
    expect(stripe).toBeNull();
  });

  test('webhook endpoint returns 503 before signature processing', async () => {
    const response = await request(app)
      .post('/api/payment/webhook')
      .send({ type: 'checkout.session.completed' });

    expect(response.status).toBe(503);
    expect(response.body.message).toBe('Payments are currently unavailable');
  });

  test('verification endpoint returns 503 before retrieving a session', async () => {
    const response = await request(app)
      .post('/api/payment/verify')
      .send({});

    expect(response.status).toBe(503);
    expect(response.body.message).toBe('Payments are currently unavailable');
  });

  test('booking endpoint returns 503 before creating a Checkout Session', async () => {
    const response = await request(app)
      .post('/api/bookings')
      .send({
        listingId: '64b000000000000000000002',
        checkIn: dateOnly(7),
        checkOut: dateOnly(9),
        guests: 1,
      });

    expect(response.status).toBe(503);
    expect(response.body.message).toBe('Payments are currently unavailable');
  });
});
