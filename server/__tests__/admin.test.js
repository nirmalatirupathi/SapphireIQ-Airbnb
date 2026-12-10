import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../app.js';
import User from '../models/User.js';
import Listing from '../models/Listing.js';
import Booking from '../models/Booking.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import AdminAuditLog from '../models/AdminAuditLog.js';

let mongoServer;

const makeUser = (role = 'guest', values = {}) =>
  User.create({
    name: `${role} user`,
    email: `${role}-${Math.random().toString(36).slice(2)}@example.com`,
    password: 'secure-password',
    role,
    isHost: role === 'host',
    ...values,
  });

const tokenFor = (user) =>
  jwt.sign(
    { id: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

const authenticated = (method, path, user) =>
  request(app)[method](path).set('Authorization', `Bearer ${tokenFor(user)}`);

const makeListing = (host, values = {}) =>
  Listing.create({
    host: host._id,
    title: 'Admin test listing',
    description: 'Listing for admin API integration tests.',
    propertyType: 'apartment',
    address: '1 Admin Way',
    city: 'Test City',
    country: 'Test Country',
    pricePerNight: 100,
    capacity: 2,
    bedrooms: 1,
    bathrooms: 1,
    ...values,
  });

const makeBooking = ({
  guest,
  listing,
  status = 'pending',
  paymentStatus = 'unpaid',
  checkIn = new Date('2025-03-01T00:00:00.000Z'),
  totalPrice = 120,
  createdAt,
} = {}) => Booking.create({
  listing: listing._id,
  guest: guest._id,
  checkIn,
  checkOut: new Date(checkIn.getTime() + 2 * 24 * 60 * 60 * 1000),
  guests: 2,
  nights: 2,
  pricePerNight: totalPrice / 2,
  subtotal: totalPrice,
  totalPrice,
  status,
  paymentStatus,
  ...(createdAt && { createdAt }),
});

const makePayment = ({
  booking,
  guest,
  status = 'pending',
  amount = booking.totalPrice,
  currency = 'usd',
  createdAt,
} = {}) => Payment.create({
  booking: booking._id,
  user: guest._id,
  amount,
  currency,
  status,
  stripeSessionId: `cs_admin_test_${Math.random().toString(36).slice(2)}`,
  stripePaymentIntentId: `pi_admin_test_${Math.random().toString(36).slice(2)}`,
  stripeReceiptUrl: 'https://receipt.example.test/secret',
  paymentMethod: 'card',
  ...(createdAt && { createdAt }),
});

beforeAll(async () => {
  mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.createIndexes(),
    Listing.createIndexes(),
    Booking.createIndexes(),
    Payment.createIndexes(),
    Review.createIndexes(),
    AdminAuditLog.createIndexes(),
  ]);
}, 30000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    AdminAuditLog.deleteMany({}),
    Review.deleteMany({}),
    Payment.deleteMany({}),
    Booking.deleteMany({}),
    Listing.deleteMany({}),
    User.deleteMany({}),
  ]);
});

describe('admin route authorization', () => {
  const routes = [
    ['get', '/api/admin/stats'],
    ['get', '/api/admin/analytics'],
    ['get', '/api/admin/users'],
    ['put', '/api/admin/users/aaaaaaaaaaaaaaaaaaaaaaaa/suspend'],
    ['get', '/api/admin/listings'],
    ['put', '/api/admin/listings/aaaaaaaaaaaaaaaaaaaaaaaa'],
    ['get', '/api/admin/bookings'],
    ['get', '/api/admin/payments'],
    ['get', '/api/admin/reviews'],
    ['put', '/api/admin/reviews/aaaaaaaaaaaaaaaaaaaaaaaa'],
  ];

  test.each(routes)('%s %s rejects unauthenticated callers', async (method, path) => {
    const response = await request(app)[method](path);
    expect(response.status).toBe(401);
  });

  test.each(['guest', 'host'])('%s cannot use admin APIs', async (role) => {
    const user = await makeUser(role);
    for (const [method, path] of routes) {
      const response = await authenticated(method, path, user)
        .send(method === 'put' ? { action: 'approve' } : undefined);
      expect(response.status).toBe(403);
    }
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });
});

describe('admin list validation and pagination', () => {
  test.each([
    '/api/admin/users?role=superadmin',
    '/api/admin/users?status=unknown',
    '/api/admin/users?hostStatus=unknown',
    '/api/admin/users?verification=unknown',
    `/api/admin/users?search=${'a'.repeat(101)}`,
    '/api/admin/users?search=%20%20%20',
    `/api/admin/listings?search=${'a'.repeat(101)}`,
    '/api/admin/users?page=0',
    '/api/admin/users?page=10001',
    '/api/admin/users?limit=101',
    '/api/admin/users?sort=password',
    '/api/admin/users?order=sideways',
    '/api/admin/users?unexpected=value',
    '/api/admin/listings?status=unknown',
    '/api/admin/bookings?paymentStatus=unknown',
    '/api/admin/bookings?guestId=not-an-id',
    '/api/admin/bookings?listingId=not-an-id',
    '/api/admin/bookings?checkInFrom=2025-02-30',
    '/api/admin/bookings?checkInFrom=2025-03-02&checkInTo=2025-03-01',
    '/api/admin/bookings?sort=guest.email',
    '/api/admin/payments?status=unknown',
    '/api/admin/payments?currency=USDT',
    '/api/admin/payments?currency=%24%24%24',
    '/api/admin/payments?bookingId=not-an-id',
    '/api/admin/payments?guestId=not-an-id',
    '/api/admin/payments?createdFrom=not-a-date',
    '/api/admin/payments?createdFrom=2025-03-02&createdTo=2025-03-01',
    '/api/admin/payments?sort=stripeSessionId',
    '/api/admin/reviews?status=unknown',
    `/api/admin/reviews?search=${'a'.repeat(101)}`,
    '/api/admin/reviews?unreported=true',
    '/api/admin/reviews?sort=comment',
    '/api/admin/stats?limit=1',
    '/api/admin/analytics?from=2025-01-01',
    '/api/admin/analytics?to=2025-01-31',
    '/api/admin/analytics?from=2025-02-29&to=2025-03-01',
    '/api/admin/analytics?from=2025-03-02&to=2025-03-01',
    '/api/admin/analytics?from=2024-01-01&to=2025-01-01',
    '/api/admin/analytics?interval=yearly',
    '/api/admin/analytics?unknown=true',
  ])('rejects invalid admin list query %s', async (path) => {
    const admin = await makeUser('admin');
    const response = await authenticated('get', path, admin);
    expect(response.status).toBe(400);
  });

  test('uses bounded defaults, returns pagination headers, and accepts maximum limit', async () => {
    const admin = await makeUser('admin');
    await Promise.all([makeUser(), makeUser(), makeUser()]);

    const defaultResponse = await authenticated('get', '/api/admin/users', admin);
    expect(defaultResponse.status).toBe(200);
    expect(defaultResponse.body).toHaveLength(4);
    expect(defaultResponse.headers['x-page']).toBe('1');
    expect(defaultResponse.headers['x-limit']).toBe('25');
    expect(defaultResponse.headers['x-total-count']).toBe('4');

    const maximumResponse = await authenticated('get', '/api/admin/users?limit=100', admin);
    expect(maximumResponse.status).toBe(200);
    expect(maximumResponse.headers['x-limit']).toBe('100');
  });

  test('sorts only by allowlisted fields with a stable ID tie-breaker', async () => {
    const admin = await makeUser('admin');
    await makeUser('guest', { name: 'Zed' });
    await makeUser('guest', { name: 'Alice' });

    const response = await authenticated('get', '/api/admin/users?sort=name&order=asc', admin);
    expect(response.status).toBe(200);
    expect(response.body.map((user) => user.name)).toEqual(['Alice', 'Zed', 'admin user']);
  });

  test('searches name and email literally and combines search with role and account status', async () => {
    const admin = await makeUser('admin');
    const matching = await makeUser('guest', {
      name: 'A.+ Guest',
      email: 'literal-search@example.test',
    });
    const suspended = await makeUser('guest', { name: 'A.+ Suspended', isSuspended: true });
    const inactive = await makeUser('guest', { name: 'Inactive guest', isActive: false });
    await makeUser('host', { name: 'A.+ Host' });

    const nameSearch = await authenticated(
      'get',
      '/api/admin/users?search=A.%2B&role=guest&status=active',
      admin
    );
    expect(nameSearch.status).toBe(200);
    expect(nameSearch.body.map((listedUser) => listedUser._id)).toEqual([
      matching._id.toString(),
    ]);

    const emailSearch = await authenticated(
      'get',
      '/api/admin/users?search=literal-search%40example.test',
      admin
    );
    expect(emailSearch.status).toBe(200);
    expect(emailSearch.body.map((listedUser) => listedUser._id)).toEqual([
      matching._id.toString(),
    ]);

    const suspendedFilter = await authenticated(
      'get',
      '/api/admin/users?status=suspended&search=A.%2B',
      admin
    );
    expect(suspendedFilter.body.map((listedUser) => listedUser._id)).toEqual([
      suspended._id.toString(),
    ]);

    const inactiveFilter = await authenticated(
      'get',
      '/api/admin/users?status=inactive',
      admin
    );
    expect(inactiveFilter.body.map((listedUser) => listedUser._id)).toEqual([
      inactive._id.toString(),
    ]);
  });

  test('filters hosts by either existing host privilege field and by verification', async () => {
    const admin = await makeUser('admin');
    const roleHost = await makeUser('host', { name: 'Role host', isHost: false });
    const flagHost = await makeUser('guest', {
      name: 'Privilege host',
      isHost: true,
      isVerified: true,
    });
    await makeUser('guest', { name: 'Ordinary guest', isHost: false });

    const hosts = await authenticated(
      'get',
      '/api/admin/users?hostStatus=host&sort=name&order=asc',
      admin
    );
    expect(hosts.status).toBe(200);
    expect(hosts.body.map((listedUser) => listedUser._id).sort()).toEqual(
      [roleHost._id.toString(), flagHost._id.toString()].sort()
    );

    const verifiedHosts = await authenticated(
      'get',
      '/api/admin/users?hostStatus=host&verification=verified',
      admin
    );
    expect(verifiedHosts.body.map((listedUser) => listedUser._id)).toEqual([
      flagHost._id.toString(),
    ]);

    const nonHosts = await authenticated(
      'get',
      '/api/admin/users?hostStatus=non_host',
      admin
    );
    expect(nonHosts.body.map((listedUser) => listedUser.name).sort()).toEqual([
      'admin user',
      'Ordinary guest',
    ].sort());
  });

  test('never returns sensitive authentication fields in user listings', async () => {
    const admin = await makeUser('admin');
    await makeUser('guest', {
      resetPasswordToken: 'must-not-leak',
      resetPasswordExpire: new Date(),
    });

    const response = await authenticated('get', '/api/admin/users', admin);
    expect(response.status).toBe(200);
    for (const user of response.body) {
      expect(user).not.toHaveProperty('password');
      expect(user).not.toHaveProperty('resetPasswordToken');
      expect(user).not.toHaveProperty('resetPasswordExpire');
      expect(user).not.toHaveProperty('tokenVersion');
      expect(user).not.toHaveProperty('avatarPublicId');
    }
  });
});

describe('admin stats compatibility', () => {
  test('preserves the legacy all-time response shape and paid-booking total', async () => {
    const admin = await makeUser('admin');
    const guest = await makeUser('guest');
    const host = await makeUser('host');
    const listing = await makeListing(host);
    await makeBooking({
      guest,
      listing,
      status: 'confirmed',
      paymentStatus: 'paid',
      totalPrice: 125,
    });
    await makeBooking({
      guest,
      listing,
      status: 'pending',
      paymentStatus: 'unpaid',
      totalPrice: 75,
    });

    const response = await authenticated('get', '/api/admin/stats', admin);

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual([
      'approvedListings',
      'totalBookings',
      'totalHosts',
      'totalListings',
      'totalRevenue',
      'totalUsers',
    ]);
    expect(response.body).toEqual({
      totalUsers: 3,
      totalHosts: 1,
      totalListings: 1,
      approvedListings: 0,
      totalBookings: 2,
      totalRevenue: 125,
    });
  });
});

describe('admin analytics', () => {
  test('validates UTC date ranges and defaults to the last 30 days', async () => {
    const admin = await makeUser('admin');
    const defaultResponse = await authenticated(
      'get',
      '/api/admin/analytics',
      admin
    );
    expect(defaultResponse.status).toBe(200);
    expect(defaultResponse.body.range.interval).toBe('daily');
    const defaultDays = (
      new Date(`${defaultResponse.body.range.to}T00:00:00.000Z`).getTime() -
      new Date(`${defaultResponse.body.range.from}T00:00:00.000Z`).getTime()
    ) / 86400000 + 1;
    expect(defaultDays).toBe(30);

    const maximumRange = await authenticated(
      'get',
      '/api/admin/analytics?from=2024-01-01&to=2024-12-31&interval=weekly',
      admin
    );
    expect(maximumRange.status).toBe(200);
    expect(maximumRange.body.range).toEqual({
      from: '2024-01-01',
      to: '2024-12-31',
      interval: 'weekly',
    });
    expect(maximumRange.body.timeSeries.length).toBeGreaterThan(50);

    const monthly = await authenticated(
      'get',
      '/api/admin/analytics?from=2025-06-10&to=2025-06-12&interval=monthly',
      admin
    );
    expect(monthly.status).toBe(200);
    expect(monthly.body.timeSeries.map(({ period }) => period)).toEqual(['2025-06']);
  });

  test('aggregates bounded UTC cohorts, status snapshots, and currency-separated payment records', async () => {
    const admin = await makeUser('admin');
    const start = new Date('2025-06-10T00:00:00.000Z');
    const endOfRange = new Date('2025-06-11T23:59:59.999Z');
    const endExclusive = new Date('2025-06-12T00:00:00.000Z');
    const host = await makeUser('host', { name: 'Analytics host', createdAt: start });
    const guest = await makeUser('guest', { name: 'Analytics guest', createdAt: endOfRange });
    const privilegeHost = await makeUser('guest', {
      name: 'Analytics privilege host',
      isHost: true,
      createdAt: endOfRange,
    });
    await makeUser('guest', { name: 'Outside range', createdAt: endExclusive });

    const listing = await makeListing(host, {
      title: 'Analytics public listing',
      isApproved: true,
      isAvailable: true,
      isSuspended: false,
      createdAt: start,
    });
    await makeListing(host, {
      title: 'Outside range listing',
      createdAt: endExclusive,
    });

    const paidBooking = await makeBooking({
      guest,
      listing,
      status: 'confirmed',
      paymentStatus: 'paid',
      totalPrice: 120,
      createdAt: start,
    });
    const refundedBooking = await makeBooking({
      guest,
      listing,
      status: 'cancelled',
      paymentStatus: 'refunded',
      totalPrice: 55,
      createdAt: endOfRange,
    });
    await makeBooking({
      guest,
      listing,
      status: 'pending',
      paymentStatus: 'unpaid',
      createdAt: endExclusive,
    });
    const usdPayment = await makePayment({
      booking: paidBooking,
      guest,
      status: 'succeeded',
      amount: 120,
      currency: 'usd',
      createdAt: start,
    });
    const eurPayment = await makePayment({
      booking: refundedBooking,
      guest,
      status: 'refunded',
      amount: 55,
      currency: 'eur',
      createdAt: endOfRange,
    });
    await makePayment({
      booking: refundedBooking,
      guest,
      status: 'failed',
      amount: 99,
      currency: 'gbp',
      createdAt: endExclusive,
    });

    const approvedBooking = await makeBooking({ guest, listing, createdAt: start });
    const reportedBooking = await makeBooking({ guest, listing, createdAt: endOfRange });
    await Review.create({
      listing: listing._id,
      booking: approvedBooking._id,
      guest: guest._id,
      rating: 5,
      comment: 'Analytics approved review',
      isApproved: true,
      createdAt: start,
    });
    await Review.create({
      listing: listing._id,
      booking: reportedBooking._id,
      guest: guest._id,
      rating: 3,
      comment: 'Analytics reported review',
      isApproved: true,
      isReported: true,
      createdAt: endOfRange,
    });

    const response = await authenticated(
      'get',
      '/api/admin/analytics?from=2025-06-10&to=2025-06-11&interval=daily',
      admin
    );

    expect(response.status).toBe(200);
    expect(response.body.users).toEqual({ newUsers: 3, newHosts: 2 });
    expect(response.body.listings).toEqual({
      created: 1,
      currentStatusSnapshot: {
        approved: 1,
        public: 1,
        pending: 0,
        suspended: 0,
      },
    });
    expect(response.body.bookings.created).toBe(4);
    expect(response.body.bookings.currentStatusSnapshot.bookingStatuses).toEqual({
      cancelled: 1,
      confirmed: 1,
      pending: 2,
    });
    expect(response.body.bookings.currentStatusSnapshot.paymentStatuses).toEqual({
      paid: 1,
      refunded: 1,
      unpaid: 2,
    });
    expect(response.body.bookings.grossPaidBookingValue).toMatchObject({
      amount: 120,
      currency: 'USD',
    });
    expect(response.body.payments.recordsCreated).toBe(2);
    expect(response.body.payments.currentStatusSnapshot.byCurrencyAndStatus).toEqual([
      { currency: 'EUR', status: 'refunded', count: 1, amount: 55 },
      { currency: 'USD', status: 'succeeded', count: 1, amount: 120 },
    ]);
    expect(response.body.reviews).toMatchObject({
      created: 2,
      averageRating: 4,
      currentStatusSnapshot: {
        approved: 2,
        reported: 1,
        unapprovedAndUnreported: 0,
      },
    });
    expect(response.body.timeSeries).toHaveLength(2);
    expect(response.body.timeSeries[0]).toMatchObject({
      period: '2025-06-10',
      newUsers: 1,
      newHosts: 1,
      newListings: 1,
      newBookings: 2,
      currentlyPaidBookingValue: 120,
      paymentRecordsCreated: 1,
      newReviews: 1,
    });
    expect(response.body.timeSeries[1]).toMatchObject({
      period: '2025-06-11',
      newUsers: 2,
      newHosts: 1,
      newBookings: 2,
      currentlyPaidBookingValue: 0,
      paymentRecordsCreated: 1,
      newReviews: 1,
    });
    expect(response.body.financials.grossPaidBookingValue.amount).toBe(120);
    expect(response.body.financials.platformRevenue).toEqual({
      amount: null,
      currency: null,
      status: 'not_tracked',
    });
    expect(response.body.payments.currentStatusSnapshot.basis).toContain(
      'not payment events'
    );
    const responseText = JSON.stringify(response.body);
    expect(responseText).not.toContain(guest.email);
    expect(responseText).not.toContain(usdPayment.stripeSessionId);
    expect(responseText).not.toContain(eurPayment.stripePaymentIntentId);
    expect(responseText).not.toContain(usdPayment._id.toString());
  });

  test('returns explicit zero metrics and unavailable platform revenue for empty ranges', async () => {
    const admin = await makeUser('admin');
    const response = await authenticated(
      'get',
      '/api/admin/analytics?from=2001-01-01&to=2001-01-02&interval=daily',
      admin
    );

    expect(response.status).toBe(200);
    expect(response.body.users).toEqual({ newUsers: 0, newHosts: 0 });
    expect(response.body.listings.created).toBe(0);
    expect(response.body.bookings.created).toBe(0);
    expect(response.body.payments.recordsCreated).toBe(0);
    expect(response.body.payments.currentStatusSnapshot.byCurrencyAndStatus).toEqual([]);
    expect(response.body.reviews.created).toBe(0);
    expect(response.body.reviews.averageRating).toBe(0);
    expect(response.body.financials.grossPaidBookingValue.amount).toBe(0);
    expect(response.body.financials.platformRevenue.status).toBe('not_tracked');
    expect(response.body.timeSeries).toHaveLength(2);
    expect(response.body.timeSeries.every((point) => (
      Object.entries(point)
        .filter(([key]) => key !== 'period')
        .every(([, value]) => value === 0)
    ))).toBe(true);
  });
});

describe('admin booking and payment oversight', () => {
  test('filters searchable bookings by state, guest, listing, and inclusive UTC check-in dates', async () => {
    const admin = await makeUser('admin');
    const guest = await makeUser('guest', { name: 'Searchable Booking Guest' });
    const otherGuest = await makeUser('guest', { name: 'Different Guest' });
    const host = await makeUser('host');
    const listing = await makeListing(host);
    listing.title = 'Dune Villa';
    await listing.save();
    const otherListing = await makeListing(host);

    const matching = await makeBooking({
      guest,
      listing,
      status: 'confirmed',
      paymentStatus: 'paid',
      checkIn: new Date('2025-03-02T00:00:00.000Z'),
    });
    await Booking.updateOne(
      { _id: matching._id },
      {
        $set: {
          stripeSessionId: 'private-booking-session',
          stripePaymentIntentId: 'private-booking-intent',
        },
      }
    );
    await makeBooking({
      guest,
      listing,
      status: 'confirmed',
      paymentStatus: 'paid',
      checkIn: new Date('2025-03-03T00:00:00.000Z'),
    });
    await makeBooking({
      guest: otherGuest,
      listing: otherListing,
      status: 'pending',
      paymentStatus: 'unpaid',
      checkIn: new Date('2025-03-02T00:00:00.000Z'),
    });

    const response = await authenticated(
      'get',
      `/api/admin/bookings?status=confirmed&paymentStatus=paid&guestId=${guest._id}` +
        `&listingId=${listing._id}&checkInFrom=2025-03-01&checkInTo=2025-03-02&search=Dune%20Villa`,
      admin
    );

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      _id: matching._id.toString(),
      status: 'confirmed',
      paymentStatus: 'paid',
      listing: { title: 'Dune Villa', city: 'Test City' },
      guest: { name: 'Searchable Booking Guest' },
    });
    expect(response.body[0].stripeSessionId).toBeUndefined();
    expect(response.body[0].stripePaymentIntentId).toBeUndefined();
    expect(response.body[0].guest.password).toBeUndefined();
    expect(response.body[0].listing.host).toBeUndefined();
  });

  test('sorts and paginates bookings without changing booking records', async () => {
    const admin = await makeUser('admin');
    const guest = await makeUser();
    const host = await makeUser('host');
    const listing = await makeListing(host);
    const first = await makeBooking({
      guest,
      listing,
      checkIn: new Date('2025-03-01T00:00:00.000Z'),
    });
    const second = await makeBooking({
      guest,
      listing,
      checkIn: new Date('2025-03-02T00:00:00.000Z'),
    });
    await makeBooking({
      guest,
      listing,
      checkIn: new Date('2025-03-03T00:00:00.000Z'),
    });
    const before = await Promise.all([
      Booking.findById(first._id).lean(),
      Booking.findById(second._id).lean(),
    ]);

    const response = await authenticated(
      'get',
      '/api/admin/bookings?page=2&limit=1&sort=checkIn&order=asc',
      admin
    );

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]._id).toBe(second._id.toString());
    expect(response.headers['x-total-count']).toBe('3');
    expect(response.headers['x-total-pages']).toBe('3');
    expect(await Booking.findById(first._id).lean()).toEqual(before[0]);
    expect(await Booking.findById(second._id).lean()).toEqual(before[1]);
  });

  test('searches and filters payment history, flags status mismatches, and omits payment secrets', async () => {
    const admin = await makeUser('admin');
    const guest = await makeUser('guest', { name: 'Payment Search Guest' });
    const host = await makeUser('host');
    const listing = await makeListing(host);
    listing.title = 'Payment Search Listing';
    await listing.save();
    const paidBooking = await makeBooking({
      guest,
      listing,
      status: 'completed',
      paymentStatus: 'paid',
    });
    const mismatchedBooking = await makeBooking({
      guest,
      listing,
      status: 'completed',
      paymentStatus: 'paid',
    });
    const unpaidBooking = await makeBooking({
      guest,
      listing,
      paymentStatus: 'unpaid',
    });
    const succeeded = await makePayment({
      booking: paidBooking,
      guest,
      status: 'succeeded',
      amount: 120,
      currency: 'usd',
      createdAt: new Date('2025-03-01T15:00:00.000Z'),
    });
    const refunded = await makePayment({
      booking: mismatchedBooking,
      guest,
      status: 'refunded',
      amount: 45,
      currency: 'eur',
      createdAt: new Date('2025-03-02T12:00:00.000Z'),
    });
    const pending = await makePayment({
      booking: unpaidBooking,
      guest,
      status: 'pending',
      amount: 30,
      currency: 'usd',
      createdAt: new Date('2025-03-03T08:00:00.000Z'),
    });
    const bookingBefore = await Booking.findById(mismatchedBooking._id).lean();
    const paymentBefore = await Payment.findById(refunded._id).lean();

    const filtered = await authenticated(
      'get',
      '/api/admin/payments?status=refunded&currency=EUR&createdFrom=2025-03-02' +
        '&createdTo=2025-03-02&search=Payment%20Search%20Guest',
      admin
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body).toHaveLength(1);
    expect(filtered.body[0]._id).toBe(refunded._id.toString());
    expect(filtered.body[0].statusMismatch).toBe(true);
    expect(filtered.body[0].bookingPaymentStatus).toBe('paid');
    expect(filtered.body[0].booking.listing.title).toBe('Payment Search Listing');

    const allPayments = await authenticated(
      'get',
      `/api/admin/payments?search=${paidBooking._id}`,
      admin
    );
    expect(allPayments.status).toBe(200);
    expect(allPayments.body.map((payment) => payment._id)).toContain(succeeded._id.toString());

    const paymentIdSearch = await authenticated(
      'get',
      `/api/admin/payments?search=${refunded._id}`,
      admin
    );
    expect(paymentIdSearch.status).toBe(200);
    expect(paymentIdSearch.body.map((payment) => payment._id)).toEqual([
      refunded._id.toString(),
    ]);

    const byStatus = await authenticated(
      'get',
      '/api/admin/payments?sort=amount&order=asc&limit=1&page=2',
      admin
    );
    expect(byStatus.status).toBe(200);
    expect(byStatus.headers['x-total-count']).toBe('3');
    expect(byStatus.body).toHaveLength(1);
    expect(byStatus.body[0]._id).toBe(refunded._id.toString());

    for (const payment of [filtered.body[0], ...byStatus.body]) {
      expect(payment.stripeSessionId).toBeUndefined();
      expect(payment.stripePaymentIntentId).toBeUndefined();
      expect(payment.stripeRefundId).toBeUndefined();
      expect(payment.stripeReceiptUrl).toBeUndefined();
      expect(payment.paymentMethod).toBeUndefined();
      expect(payment.user).toBeUndefined();
      expect(payment.booking.stripeSessionId).toBeUndefined();
      expect(payment.booking.guest.password).toBeUndefined();
    }

    const otherStatuses = await authenticated('get', '/api/admin/payments', admin);
    const byId = new Map(otherStatuses.body.map((payment) => [payment._id, payment]));
    expect(byId.get(succeeded._id.toString()).statusMismatch).toBe(false);
    expect(byId.get(pending._id.toString()).statusMismatch).toBe(false);
    expect(await Booking.findById(mismatchedBooking._id).lean()).toEqual(bookingBefore);
    expect(await Payment.findById(refunded._id).lean()).toEqual(paymentBefore);
  });
});

describe('admin review moderation queue', () => {
  test('filters pending, approved, rejected, and reported reviews with safe projections', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host');
    const guest = await makeUser('guest', { name: 'Queue Search Guest' });
    const listing = await makeListing(host);
    listing.title = 'Queue Search Listing';
    await listing.save();

    const makeQueueReview = async ({ rating, isApproved, isReported = false, comment }) => {
      const booking = await makeBooking({ guest, listing });
      return Review.create({
        listing: listing._id,
        booking: booking._id,
        guest: guest._id,
        rating,
        comment,
        isApproved,
        isReported,
      });
    };

    const pending = await makeQueueReview({
      rating: 1,
      isApproved: false,
      comment: 'Pending queue entry',
    });
    const approved = await makeQueueReview({
      rating: 2,
      isApproved: true,
      comment: 'Approved queue entry',
    });
    const rejected = await makeQueueReview({
      rating: 3,
      isApproved: false,
      comment: 'Rejected queue entry',
    });
    const reported = await makeQueueReview({
      rating: 4,
      isApproved: true,
      isReported: true,
      comment: 'Reported queue entry',
    });
    await AdminAuditLog.create({
      admin: admin._id,
      action: 'reject',
      entityType: 'review',
      entityId: rejected._id,
    });
    await AdminAuditLog.create({
      admin: admin._id,
      action: 'report',
      entityType: 'review',
      entityId: reported._id,
    });

    const expectedQueues = [
      ['pending', pending, 'pending'],
      ['approved', approved, 'approved'],
      ['rejected', rejected, 'rejected'],
      ['reported', reported, 'reported'],
    ];
    for (const [status, expected, moderationStatus] of expectedQueues) {
      const response = await authenticated(
        'get',
        `/api/admin/reviews?status=${status}`,
        admin
      );
      expect(response.status).toBe(200);
      expect(response.body.map((review) => review._id)).toEqual([
        expected._id.toString(),
      ]);
      expect(response.body[0].moderationStatus).toBe(moderationStatus);
      expect(response.body[0].moderationRevision).toBeUndefined();
      expect(response.body[0].booking).toBeUndefined();
      expect(response.body[0].guest.password).toBeUndefined();
      expect(response.body[0].guest.email).toBeUndefined();
    }

    const search = await authenticated(
      'get',
      '/api/admin/reviews?status=all&search=Queue%20Search%20Guest',
      admin
    );
    expect(search.status).toBe(200);
    expect(search.body).toHaveLength(4);
    expect(search.body[0].listing.title).toBe('Queue Search Listing');

    const commentSearch = await authenticated(
      'get',
      '/api/admin/reviews?status=all&search=Rejected%20queue%20entry',
      admin
    );
    expect(commentSearch.status).toBe(200);
    expect(commentSearch.body.map((review) => review._id)).toContain(
      rejected._id.toString()
    );

    const listingSearch = await authenticated(
      'get',
      '/api/admin/reviews?status=all&search=Queue%20Search%20Listing',
      admin
    );
    expect(listingSearch.status).toBe(200);
    expect(listingSearch.body).toHaveLength(4);
  });

  test('uses bounded pagination and allowlisted sorting for the moderation queue', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host');
    const guest = await makeUser();
    const listing = await makeListing(host);
    for (const rating of [5, 1, 3]) {
      const booking = await makeBooking({ guest, listing });
      await Review.create({
        listing: listing._id,
        booking: booking._id,
        guest: guest._id,
        rating,
        comment: `Rating ${rating}`,
        isApproved: true,
      });
    }

    const response = await authenticated(
      'get',
      '/api/admin/reviews?status=all&sort=rating&order=asc&limit=1&page=2',
      admin
    );

    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0].rating).toBe(3);
    expect(response.headers['x-total-count']).toBe('3');
    expect(response.headers['x-total-pages']).toBe('3');
  });
});

describe('admin listing response projection', () => {
  test('omits private listing fields from list and moderation responses', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host');
    const listing = await makeListing(host, {
      address: 'Private street address',
      zipCode: 'Private ZIP',
      location: { type: 'Point', coordinates: [-73.9, 40.7] },
      images: [{
        url: 'https://images.example.test/listing.jpg',
        publicId: 'private-cloud-provider-id',
        alt: 'Listing image',
      }],
    });

    const listResponse = await authenticated(
      'get',
      '/api/admin/listings?status=pending',
      admin
    );
    expect(listResponse.status).toBe(200);
    const listed = listResponse.body[0];
    expect(listed).toMatchObject({
      _id: listing._id.toString(),
      title: listing.title,
      city: listing.city,
      country: listing.country,
      host: { name: host.name, email: host.email },
      images: [{ url: 'https://images.example.test/listing.jpg', alt: 'Listing image' }],
    });
    expect(listed).not.toHaveProperty('address');
    expect(listed).not.toHaveProperty('zipCode');
    expect(listed).not.toHaveProperty('location');
    expect(listed.images[0]).not.toHaveProperty('publicId');

    const actionResponse = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'approve' });
    expect(actionResponse.status).toBe(200);
    expect(actionResponse.body.listing).not.toHaveProperty('address');
    expect(actionResponse.body.listing).not.toHaveProperty('location');
    expect(actionResponse.body.listing.images[0]).not.toHaveProperty('publicId');
  });
});

describe('admin mutation validation and audit records', () => {
  test('records an explicit user state change with actor, entity, timestamp, and reason', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('guest');

    const response = await authenticated(
      'put',
      `/api/admin/users/${target._id}/suspend`,
      admin
    ).send({ action: 'suspend', reason: 'Policy violation' });

    expect(response.status).toBe(200);
    expect(response.body.isSuspended).toBe(true);
    const audit = await AdminAuditLog.findOne({ entityId: target._id });
    expect(audit).toMatchObject({
      admin: admin._id,
      action: 'suspend',
      entityType: 'user',
      entityId: target._id,
      reason: 'Policy violation',
    });
    expect(audit.timestamp).toBeInstanceOf(Date);
  });

  test('does not create an audit record for invalid IDs, actions, or failed targets', async () => {
    const admin = await makeUser('admin');
    const validTargetId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const invalidId = await authenticated(
      'put',
      '/api/admin/users/not-an-id/suspend',
      admin
    ).send({ action: 'suspend' });
    const invalidAction = await authenticated(
      'put',
      `/api/admin/users/${validTargetId}/suspend`,
      admin
    ).send({ action: 'promote' });
    const missingTarget = await authenticated(
      'put',
      `/api/admin/users/${validTargetId}/suspend`,
      admin
    ).send({ action: 'suspend' });
    const invalidListingId = await authenticated(
      'put',
      '/api/admin/listings/not-an-id',
      admin
    ).send({ action: 'approve' });

    expect(invalidId.status).toBe(400);
    expect(invalidAction.status).toBe(400);
    expect(missingTarget.status).toBe(404);
    expect(invalidListingId.status).toBe(400);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  test('does not create duplicate audit records for an idempotent state request', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('guest', { isSuspended: true });

    const response = await authenticated(
      'put',
      `/api/admin/users/${target._id}/suspend`,
      admin
    ).send({ action: 'suspend' });

    expect(response.status).toBe(200);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  test('prevents self-suspension and protects every admin account', async () => {
    const admin = await makeUser('admin');
    const otherAdmin = await makeUser('admin', { name: 'Other admin' });

    const selfAttempt = await authenticated(
      'put',
      `/api/admin/users/${admin._id}/suspend`,
      admin
    ).send({ action: 'suspend' });
    const otherAdminAttempt = await authenticated(
      'put',
      `/api/admin/users/${otherAdmin._id}/suspend`,
      admin
    ).send({ action: 'suspend' });

    expect(selfAttempt.status).toBe(403);
    expect(otherAdminAttempt.status).toBe(400);
    expect((await User.findById(admin._id)).isSuspended).toBe(false);
    expect((await User.findById(otherAdmin._id)).isSuspended).toBe(false);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  test('reactivates with an explicit action and does not change host or verification privileges', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host', {
      isSuspended: true,
      isVerified: true,
      isActive: true,
    });

    const response = await authenticated(
      'put',
      `/api/admin/users/${host._id}/suspend`,
      admin
    ).send({ action: 'reactivate' });
    const repeatedResponse = await authenticated(
      'put',
      `/api/admin/users/${host._id}/suspend`,
      admin
    ).send({ action: 'reactivate' });
    const updatedHost = await User.findById(host._id);

    expect(response.status).toBe(200);
    expect(repeatedResponse.status).toBe(200);
    expect(updatedHost.isSuspended).toBe(false);
    expect(updatedHost.role).toBe('host');
    expect(updatedHost.isHost).toBe(true);
    expect(updatedHost.isVerified).toBe(true);
    expect(updatedHost.isActive).toBe(true);
    expect(await AdminAuditLog.countDocuments({ action: 'reactivate', entityId: host._id })).toBe(1);
  });

  test('does not report success when audit persistence fails', async () => {
    const admin = await makeUser('admin');
    const target = await makeUser('guest');
    const auditSpy = jest
      .spyOn(AdminAuditLog, 'create')
      .mockRejectedValueOnce(new Error('Audit storage unavailable'));

    const response = await authenticated(
      'put',
      `/api/admin/users/${target._id}/suspend`,
      admin
    ).send({ action: 'suspend' });

    auditSpy.mockRestore();
    expect(response.status).toBe(500);
    expect((await User.findById(target._id)).isSuspended).toBe(false);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  test('rolls back listing moderation when audit persistence fails', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host');
    const listing = await makeListing(host);
    const auditSpy = jest
      .spyOn(AdminAuditLog, 'create')
      .mockRejectedValueOnce(new Error('Audit storage unavailable'));

    const response = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'approve' });

    auditSpy.mockRestore();
    expect(response.status).toBe(500);
    const persistedListing = await Listing.findById(listing._id);
    expect(persistedListing.isApproved).toBe(false);
    expect(persistedListing.isSuspended).toBe(false);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  test('rolls back review moderation when audit persistence fails', async () => {
    const admin = await makeUser('admin');
    const guest = await makeUser('guest');
    const host = await makeUser('host');
    const listing = await makeListing(host);
    const booking = await makeBooking({
      guest,
      listing,
      status: 'completed',
      paymentStatus: 'paid',
    });
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 5,
      comment: 'Pending moderation',
      isApproved: false,
    });
    const auditSpy = jest
      .spyOn(AdminAuditLog, 'create')
      .mockRejectedValueOnce(new Error('Audit storage unavailable'));

    const response = await authenticated(
      'put',
      `/api/admin/reviews/${review._id}`,
      admin
    ).send({ action: 'approve' });

    auditSpy.mockRestore();
    expect(response.status).toBe(500);
    expect((await Review.findById(review._id)).isApproved).toBe(false);
    expect((await Listing.findById(listing._id)).reviewCount).toBe(0);
    expect(await AdminAuditLog.countDocuments()).toBe(0);
  });

  test('audits a listing moderation state change and rejects invalid actions', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host');
    const listing = await makeListing(host);

    const invalid = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'publish' });
    const invalidReason = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'approve', reason: 'r'.repeat(501) });
    expect(invalid.status).toBe(400);
    expect(invalidReason.status).toBe(400);
    expect(await AdminAuditLog.countDocuments()).toBe(0);

    const approved = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'approve', reason: 'Listing verified' });
    expect(approved.status).toBe(200);
    const audit = await AdminAuditLog.findOne({ entityId: listing._id });
    expect(audit).toMatchObject({
      admin: admin._id,
      action: 'approve',
      entityType: 'listing',
      reason: 'Listing verified',
    });
    const approvedQueue = await authenticated(
      'get',
      '/api/admin/listings?status=approved',
      admin
    );
    expect(approvedQueue.body[0].moderation).toMatchObject({
      action: 'approve',
      reason: 'Listing verified',
    });
  });

  test('filters and searches listing title, city, and host with bounded sorting', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host', { name: 'Searchable Host', email: 'host-search@example.test' });
    const first = await makeListing(host);
    first.title = 'Cabin Alpha';
    first.city = 'North Bay';
    await first.save();
    const second = await makeListing(host);
    second.title = 'Cabin Beta';
    second.city = 'South Bay';
    second.isApproved = true;
    await second.save();
    const suspended = await makeListing(host);
    suspended.title = 'Hidden Cabin';
    suspended.isSuspended = true;
    await suspended.save();
    const anotherPending = await makeListing(host);
    anotherPending.title = 'Cabin Aardvark';
    await anotherPending.save();

    const titleSearch = await authenticated(
      'get',
      '/api/admin/listings?search=Cabin%20Alpha&status=pending',
      admin
    );
    expect(titleSearch.status).toBe(200);
    expect(titleSearch.body.map((listing) => listing._id)).toEqual([first._id.toString()]);

    const firstSortedPage = await authenticated(
      'get',
      '/api/admin/listings?status=pending&sort=title&order=asc&limit=1&page=1',
      admin
    );
    const secondSortedPage = await authenticated(
      'get',
      '/api/admin/listings?status=pending&sort=title&order=asc&limit=1&page=2',
      admin
    );
    expect(firstSortedPage.body[0].title).toBe('Cabin Aardvark');
    expect(secondSortedPage.body[0].title).toBe('Cabin Alpha');
    expect(firstSortedPage.headers['x-total-count']).toBe('2');

    const hostSearch = await authenticated(
      'get',
      '/api/admin/listings?search=host-search%40example.test&status=approved',
      admin
    );
    expect(hostSearch.body.map((listing) => listing._id)).toEqual([second._id.toString()]);

    const suspendedQueue = await authenticated(
      'get',
      '/api/admin/listings?status=suspended&limit=1&sort=title&order=asc',
      admin
    );
    expect(suspendedQueue.status).toBe(200);
    expect(suspendedQueue.body).toHaveLength(1);
    expect(suspendedQueue.headers['x-total-count']).toBe('1');
    expect(suspendedQueue.body[0]._id).toBe(suspended._id.toString());
    expect(suspendedQueue.body[0].host).toMatchObject({
      name: 'Searchable Host',
      email: 'host-search@example.test',
    });
  });

  test('enforces explicit listing state transitions and leaves listing ownership and data intact', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host');
    const listing = await makeListing(host);

    const invalidSuspend = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'suspend' });
    expect(invalidSuspend.status).toBe(409);

    const rejected = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'reject', reason: 'Needs more details' });
    const repeatedReject = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'reject', reason: 'Duplicate request' });
    expect(rejected.status).toBe(200);
    expect(repeatedReject.status).toBe(200);
    const rejectedListing = await Listing.findById(listing._id);
    expect(rejectedListing.isApproved).toBe(false);
    expect(rejectedListing.isSuspended).toBe(true);

    const invalidReactivate = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'reactivate' });
    expect(invalidReactivate.status).toBe(409);

    const approved = await authenticated(
      'put',
      `/api/admin/listings/${listing._id}`,
      admin
    ).send({ action: 'approve' });
    expect(approved.status).toBe(200);

    const finalListing = await Listing.findById(listing._id);
    expect(finalListing.isApproved).toBe(true);
    expect(finalListing.isSuspended).toBe(false);
    expect(finalListing.host.toString()).toBe(host._id.toString());
    expect(finalListing.title).toBe('Admin test listing');
    expect(finalListing.pricePerNight).toBe(100);
    expect(await AdminAuditLog.countDocuments({ entityId: listing._id })).toBe(2);
    expect(
      await AdminAuditLog.countDocuments({
        entityId: listing._id,
        action: 'reject',
      })
    ).toBe(1);
  });

  test('serializes competing listing moderation actions without overwriting the winner', async () => {
    const admin = await makeUser('admin');
    const host = await makeUser('host');
    const listing = await makeListing(host);

    const [approveResponse, rejectResponse] = await Promise.all([
      authenticated('put', `/api/admin/listings/${listing._id}`, admin).send({ action: 'approve' }),
      authenticated('put', `/api/admin/listings/${listing._id}`, admin).send({ action: 'reject' }),
    ]);

    expect([approveResponse.status, rejectResponse.status].sort()).toEqual([200, 409]);
    const persistedListing = await Listing.findById(listing._id);
    expect(persistedListing.isSuspended).toBe(!persistedListing.isApproved);
    expect(persistedListing.host.toString()).toBe(host._id.toString());
    expect(persistedListing.title).toBe('Admin test listing');
    expect(await AdminAuditLog.countDocuments({ entityId: listing._id })).toBe(1);
  });

  test('audits a successful review moderation with the acting administrator', async () => {
    const admin = await makeUser('admin');
    const guest = await makeUser('guest');
    const host = await makeUser('host');
    const listing = await makeListing(host);
    const booking = await Booking.create({
      listing: listing._id,
      guest: guest._id,
      checkIn: new Date('2025-01-01T00:00:00.000Z'),
      checkOut: new Date('2025-01-02T00:00:00.000Z'),
      guests: 1,
      nights: 1,
      pricePerNight: 100,
      subtotal: 100,
      totalPrice: 100,
      status: 'completed',
      paymentStatus: 'paid',
    });
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 5,
      comment: 'Good stay',
      isApproved: false,
    });

    const response = await authenticated(
      'put',
      `/api/admin/reviews/${review._id}`,
      admin
    ).send({ action: 'approve', reason: 'Verified stay' });

    expect(response.status).toBe(200);
    const audit = await AdminAuditLog.findOne({ entityId: review._id });
    expect(audit).toMatchObject({
      admin: admin._id,
      action: 'approve',
      entityType: 'review',
      reason: 'Verified stay',
    });
  });
});
