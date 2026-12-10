import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const stripeCreate = jest.fn();
let sessionSequence = 0;

await jest.unstable_mockModule('../config/stripe.js', () => ({
  stripe: {
    checkout: {
      sessions: { create: stripeCreate },
    },
  },
  FRONTEND_URL: 'http://localhost:5173',
}));

const { default: app } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { default: Listing } = await import('../models/Listing.js');
const { default: Booking } = await import('../models/Booking.js');
const { default: BookingNight } = await import('../models/BookingNight.js');
const { default: Payment } = await import('../models/Payment.js');

let mongoServer;

const dateInUtc = (daysFromToday) => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromToday);
  return date.toISOString().slice(0, 10);
};

const makeUser = (role = 'guest') =>
  User.create({
    name: `${role} user`,
    email: `${role}-${Math.random().toString(36).slice(2)}@example.com`,
    password: 'secure-password',
    role,
    isHost: role === 'host',
  });

const makeListing = (host, overrides = {}) =>
  Listing.create({
    host: host._id,
    title: 'UTC Test Stay',
    description: 'A test listing for booking coverage.',
    propertyType: 'apartment',
    address: '1 Test Street',
    city: 'Test City',
    country: 'Test Country',
    pricePerNight: 120,
    cleaningFee: 25,
    serviceFee: 15,
    capacity: 4,
    bedrooms: 2,
    bathrooms: 1,
    isAvailable: true,
    isApproved: true,
    ...overrides,
  });

const tokenFor = (user) =>
  jwt.sign(
    { id: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

const bookingRequest = (listing, guest, checkIn, checkOut, guests = 2) =>
  request(app)
    .post('/api/bookings')
    .set('Authorization', `Bearer ${tokenFor(guest)}`)
    .send({ listingId: listing._id.toString(), checkIn, checkOut, guests });

const createStoredBooking = async ({
  listing,
  guest,
  checkIn,
  checkOut,
  status = 'pending',
  paymentStatus = 'unpaid',
}) => {
  const start = new Date(`${checkIn}T00:00:00.000Z`);
  const end = new Date(`${checkOut}T00:00:00.000Z`);
  const nights = (end - start) / (24 * 60 * 60 * 1000);
  const booking = await Booking.create({
    listing: listing._id,
    guest: guest._id,
    checkIn: start,
    checkOut: end,
    guests: 1,
    nights,
    pricePerNight: listing.pricePerNight,
    subtotal: listing.pricePerNight * nights,
    cleaningFee: listing.cleaningFee,
    serviceFee: listing.serviceFee,
    totalPrice: listing.pricePerNight * nights + listing.cleaningFee + listing.serviceFee,
    status,
    paymentStatus,
    currency: listing.currency || 'usd',
  });
  await BookingNight.insertMany(
    Array.from({ length: nights }, (_, index) => ({
      listing: listing._id,
      booking: booking._id,
      night: new Date(start.getTime() + index * 24 * 60 * 60 * 1000),
    }))
  );
  return booking;
};

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    Booking.init(),
    BookingNight.createIndexes(),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  sessionSequence = 0;
  stripeCreate.mockImplementation(async () => {
    sessionSequence += 1;
    return {
      id: `test-session-${sessionSequence}`,
      url: 'https://checkout.example.test/session',
    };
  });
  await Promise.all([
    BookingNight.deleteMany({}),
    Booking.deleteMany({}),
    Payment.deleteMany({}),
    Listing.deleteMany({}),
    User.deleteMany({}),
  ]);
});

describe('booking date and guest validation', () => {
  test('rejects invalid calendar dates and past check-in dates', async () => {
    const guest = await makeUser();
    const listing = await makeListing(await makeUser('host'));

    const invalidDate = await bookingRequest(
      listing,
      guest,
      '2028-02-30',
      '2028-03-02'
    );
    const pastDate = await bookingRequest(
      listing,
      guest,
      '2000-01-01',
      '2000-01-03'
    );

    expect(invalidDate.status).toBe(400);
    expect(pastDate.status).toBe(400);
    expect(await Booking.countDocuments()).toBe(0);
  });

  test('rejects reversed dates and guests that are not positive whole numbers', async () => {
    const guest = await makeUser();
    const listing = await makeListing(await makeUser('host'));
    const checkIn = dateInUtc(3);
    const checkOut = dateInUtc(5);

    const reversed = await bookingRequest(listing, guest, checkOut, checkIn);
    const fractionalGuests = await bookingRequest(
      listing,
      guest,
      checkIn,
      checkOut,
      1.5
    );
    const malformedGuests = await bookingRequest(
      listing,
      guest,
      checkIn,
      checkOut,
      '2guests'
    );
    const overCapacity = await bookingRequest(
      listing,
      guest,
      checkIn,
      checkOut,
      5
    );

    expect(reversed.status).toBe(400);
    expect(fractionalGuests.status).toBe(400);
    expect(malformedGuests.status).toBe(400);
    expect(overCapacity.status).toBe(400);
    expect(await Booking.countDocuments()).toBe(0);
  });

  test('calculates nights and totals from listing data on the server', async () => {
    const guest = await makeUser();
    const listing = await makeListing(await makeUser('host'));
    const response = await bookingRequest(
      listing,
      guest,
      dateInUtc(4),
      dateInUtc(7),
      '2'
    );
    const booking = await Booking.findById(response.body.bookingId);

    expect(response.status).toBe(200);
    expect(booking.nights).toBe(3);
    expect(booking.guests).toBe(2);
    expect(booking.subtotal).toBe(360);
    expect(booking.totalPrice).toBe(400);
    expect(booking.checkIn.toISOString()).toBe(`${dateInUtc(4)}T00:00:00.000Z`);
    expect(await Payment.findOne({ booking: booking._id })).toMatchObject({
      amount: 400,
      currency: 'usd',
      status: 'pending',
      stripeSessionId: 'test-session-1',
    });
    expect(stripeCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              currency: 'usd',
              unit_amount: 40000,
            }),
          }),
        ],
        payment_intent_data: {
          metadata: {
            bookingId: booking._id.toString(),
            userId: guest._id.toString(),
          },
        },
      }),
      { idempotencyKey: `booking-checkout-${booking._id}` }
    );
  });

  test('uses the listing currency and server-calculated amount despite forged client prices', async () => {
    const guest = await makeUser();
    const listing = await makeListing(await makeUser('host'), {
      pricePerNight: 19.99,
      cleaningFee: 4.5,
      serviceFee: 1.25,
      currency: 'eur',
    });
    const response = await request(app)
      .post('/api/bookings')
      .set('Authorization', `Bearer ${tokenFor(guest)}`)
      .send({
        listingId: listing._id.toString(),
        checkIn: dateInUtc(4),
        checkOut: dateInUtc(7),
        guests: 2,
        pricePerNight: 0.01,
        totalPrice: 0.01,
        currency: 'usd',
      });
    const booking = await Booking.findById(response.body.bookingId);
    const payment = await Payment.findOne({ booking: booking._id });

    expect(response.status).toBe(200);
    expect(booking).toMatchObject({
      pricePerNight: 19.99,
      subtotal: 59.97,
      cleaningFee: 4.5,
      serviceFee: 1.25,
      totalPrice: 65.72,
      currency: 'eur',
    });
    expect(payment).toMatchObject({ amount: 65.72, currency: 'eur' });
    expect(stripeCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({
              currency: 'eur',
              unit_amount: 6572,
            }),
          }),
        ],
      }),
      { idempotencyKey: `booking-checkout-${booking._id}` }
    );
  });

  test('preserves the USD interpretation for a legacy listing with no currency field', async () => {
    const host = await makeUser('host');
    const guest = await makeUser();
    const legacyListingId = new mongoose.Types.ObjectId();
    await Listing.collection.insertOne({
      _id: legacyListingId,
      host: host._id,
      title: 'Legacy USD Listing',
      description: 'No currency field, so the historical interpretation is USD.',
      propertyType: 'apartment',
      address: 'Old Street',
      city: 'Test City',
      country: 'Test Country',
      pricePerNight: 100,
      cleaningFee: 20,
      serviceFee: 10,
      capacity: 4,
      bedrooms: 2,
      bathrooms: 1,
      isAvailable: true,
      isApproved: true,
    });
    const response = await bookingRequest(
      { _id: legacyListingId },
      guest,
      dateInUtc(4),
      dateInUtc(6)
    );
    const booking = await Booking.findById(response.body.bookingId);

    expect(response.status).toBe(200);
    expect(booking).toMatchObject({ totalPrice: 230, currency: 'usd' });
    expect(stripeCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [
          expect.objectContaining({
            price_data: expect.objectContaining({ currency: 'usd', unit_amount: 23000 }),
          }),
        ],
      }),
      expect.any(Object)
    );
  });

  test('Stripe Checkout creation failure cancels the booking and releases its dates', async () => {
    const guest = await makeUser();
    const listing = await makeListing(await makeUser('host'));
    stripeCreate.mockRejectedValueOnce(new Error('Stripe unavailable'));

    const response = await bookingRequest(
      listing,
      guest,
      dateInUtc(6),
      dateInUtc(8)
    );
    const booking = await Booking.findOne({ guest: guest._id });

    expect(response.status).toBe(500);
    expect(booking.status).toBe('cancelled');
    expect(booking.paymentStatus).toBe('failed');
    expect(await BookingNight.countDocuments({ booking: booking._id })).toBe(0);
  });

  test('reports unsupported Stripe currency without leaving a pending reservation', async () => {
    const guest = await makeUser();
    const listing = await makeListing(await makeUser('host'), { currency: 'inr' });
    stripeCreate.mockRejectedValueOnce(
      Object.assign(new Error('Currency unsupported'), {
        code: 'currency_not_supported',
      })
    );

    const response = await bookingRequest(
      listing,
      guest,
      dateInUtc(6),
      dateInUtc(8)
    );
    const booking = await Booking.findOne({ guest: guest._id });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      'This listing currency is not supported for Stripe payments'
    );
    expect(booking.status).toBe('cancelled');
    expect(booking.paymentStatus).toBe('failed');
    expect(await BookingNight.countDocuments({ booking: booking._id })).toBe(0);
  });
});

describe('availability and concurrent reservations', () => {
  test('the reservation collection enforces a unique listing-night index', async () => {
    const indexes = await BookingNight.collection.indexes();
    const reservationIndex = indexes.find(
      (index) => index.key.listing === 1 && index.key.night === 1
    );

    expect(reservationIndex?.unique).toBe(true);
  });

  describe('host earnings currency separation', () => {
    test('returns gross totals separately per currency and preserves USD compatibility total', async () => {
      const host = await makeUser('host');
      const guest = await makeUser();
      const usdListing = await makeListing(host);
      const eurListing = await makeListing(host, {
        currency: 'eur',
        pricePerNight: 80,
        cleaningFee: 0,
        serviceFee: 0,
      });
      await createStoredBooking({
        listing: usdListing,
        guest,
        checkIn: dateInUtc(8),
        checkOut: dateInUtc(10),
        paymentStatus: 'paid',
      });
      await createStoredBooking({
        listing: eurListing,
        guest,
        checkIn: dateInUtc(11),
        checkOut: dateInUtc(13),
        paymentStatus: 'paid',
      });

      const response = await request(app)
        .get('/api/host/earnings')
        .set('Authorization', `Bearer ${tokenFor(host)}`);

      expect(response.status).toBe(200);
      expect(response.body.totalEarnings).toBe(280);
      expect(response.body.earningsByCurrency).toEqual([
        { currency: 'eur', total: 160, count: 1 },
        { currency: 'usd', total: 280, count: 1 },
      ]);
    });
  });

  test('availability reports occupied dates and permits an adjacent stay', async () => {
    const guest = await makeUser();
    const listing = await makeListing(await makeUser('host'));
    const checkIn = dateInUtc(5);
    const checkOut = dateInUtc(7);
    const created = await bookingRequest(listing, guest, checkIn, checkOut);

    const occupied = await request(app).get(
      `/api/bookings/availability/${listing._id}?checkIn=${checkIn}&checkOut=${checkOut}`
    );
    const adjacent = await request(app).get(
      `/api/bookings/availability/${listing._id}?checkIn=${checkOut}&checkOut=${dateInUtc(9)}`
    );
    const malformed = await request(app).get(
      `/api/bookings/availability/${listing._id}?checkIn=bad&checkOut=${checkOut}`
    );

    expect(created.status).toBe(200);
    expect(occupied.status).toBe(200);
    expect(occupied.body.available).toBe(false);
    expect(adjacent.body.available).toBe(true);
    expect(malformed.status).toBe(400);
  });

  test('allows only one concurrent booking for overlapping nights', async () => {
    const guests = await Promise.all([makeUser(), makeUser()]);
    const listing = await makeListing(await makeUser('host'));
    const checkIn = dateInUtc(8);
    const checkOut = dateInUtc(11);

    const responses = await Promise.all(
      guests.map((guest) => bookingRequest(listing, guest, checkIn, checkOut))
    );

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(await Booking.countDocuments({ status: 'pending' })).toBe(1);
    expect(await BookingNight.countDocuments({ listing: listing._id })).toBe(3);
  });
});

describe('My Trips and host reservation workflows', () => {
  test('My Trips returns only bookings belonging to the authenticated guest', async () => {
    const [guest, otherGuest, host] = await Promise.all([
      makeUser(),
      makeUser(),
      makeUser('host'),
    ]);
    const listing = await makeListing(host);
    const ownBooking = await createStoredBooking({
      listing,
      guest,
      checkIn: dateInUtc(12),
      checkOut: dateInUtc(14),
    });
    await createStoredBooking({
      listing,
      guest: otherGuest,
      checkIn: dateInUtc(15),
      checkOut: dateInUtc(17),
    });

    const response = await request(app)
      .get('/api/bookings/mine')
      .set('Authorization', `Bearer ${tokenFor(guest)}`);

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]._id).toBe(ownBooking._id.toString());
  });

  test('host can list and accept only a pending reservation for their listing', async () => {
    const host = await makeUser('host');
    const guest = await makeUser();
    const listing = await makeListing(host);
    const booking = await createStoredBooking({
      listing,
      guest,
      checkIn: dateInUtc(18),
      checkOut: dateInUtc(20),
    });

    const reservations = await request(app)
      .get('/api/host/reservations')
      .set('Authorization', `Bearer ${tokenFor(host)}`);
    const accepted = await request(app)
      .put(`/api/host/reservations/${booking._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`)
      .send({ action: 'accept' });

    expect(reservations.status).toBe(200);
    expect(reservations.body).toHaveLength(1);
    expect(accepted.status).toBe(200);
    expect(accepted.body.booking.status).toBe('confirmed');
    expect(await BookingNight.countDocuments({ booking: booking._id })).toBe(2);

    const repeatedResponse = await request(app)
      .put(`/api/host/reservations/${booking._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`)
      .send({ action: 'reject' });
    expect(repeatedResponse.status).toBe(409);
  });

  test('host rejection releases reserved nights and invalid actions are rejected', async () => {
    const host = await makeUser('host');
    const guest = await makeUser();
    const listing = await makeListing(host);
    const booking = await createStoredBooking({
      listing,
      guest,
      checkIn: dateInUtc(21),
      checkOut: dateInUtc(23),
    });

    const invalidAction = await request(app)
      .put(`/api/host/reservations/${booking._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`)
      .send({ action: 'cancel' });
    const rejected = await request(app)
      .put(`/api/host/reservations/${booking._id}`)
      .set('Authorization', `Bearer ${tokenFor(host)}`)
      .send({ action: 'reject' });

    expect(invalidAction.status).toBe(400);
    expect(rejected.status).toBe(200);
    expect(rejected.body.booking.status).toBe('rejected');
    expect(await BookingNight.countDocuments({ booking: booking._id })).toBe(0);
  });

  test('guest cancellation releases nights for a later booking', async () => {
    const guest = await makeUser();
    const host = await makeUser('host');
    const listing = await makeListing(host);
    const checkIn = dateInUtc(24);
    const checkOut = dateInUtc(26);
    const booking = await createStoredBooking({ listing, guest, checkIn, checkOut });

    const cancelled = await request(app)
      .put(`/api/bookings/${booking._id}/cancel`)
      .set('Authorization', `Bearer ${tokenFor(guest)}`);
    const availability = await request(app).get(
      `/api/bookings/availability/${listing._id}?checkIn=${checkIn}&checkOut=${checkOut}`
    );

    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking.status).toBe('cancelled');
    expect(availability.body.available).toBe(true);
  });
});
