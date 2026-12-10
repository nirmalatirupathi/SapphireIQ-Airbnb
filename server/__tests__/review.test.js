import { jest } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import app from '../app.js';
import User from '../models/User.js';
import Listing from '../models/Listing.js';
import Booking from '../models/Booking.js';
import Review from '../models/Review.js';
import AdminAuditLog from '../models/AdminAuditLog.js';
import { migrateReviewBookingIndex } from '../scripts/migrateReviewBookingIndex.js';
import { recalculateListingRating } from '../services/reviewRatingService.js';

let mongoServer;

const makeUser = (role = 'guest') =>
  User.create({
    name: `${role} user`,
    email: `${role}-${Math.random().toString(36).slice(2)}@example.com`,
    password: 'secure-password',
    role,
    isHost: role === 'host',
  });

const makeListing = (host) =>
  Listing.create({
    host: host._id,
    title: 'Review Test Stay',
    description: 'A test listing for review coverage.',
    propertyType: 'apartment',
    address: '1 Review Street',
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
  });

const makeBooking = ({ listing, guest, status = 'completed', paymentStatus = 'paid' }) =>
  Booking.create({
    listing: listing._id,
    guest: guest._id,
    checkIn: new Date('2025-01-01T00:00:00.000Z'),
    checkOut: new Date('2025-01-03T00:00:00.000Z'),
    guests: 1,
    nights: 2,
    pricePerNight: listing.pricePerNight,
    subtotal: listing.pricePerNight * 2,
    cleaningFee: listing.cleaningFee,
    serviceFee: listing.serviceFee,
    totalPrice: listing.pricePerNight * 2 + listing.cleaningFee + listing.serviceFee,
    status,
    paymentStatus,
  });

const tokenFor = (user) =>
  jwt.sign(
    { id: user._id.toString(), tokenVersion: user.tokenVersion },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

const submitReview = (user, booking, body = {}) =>
  request(app)
    .post(`/api/reviews/${booking._id}`)
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .send({ rating: 4, comment: '  A pleasant stay.  ', ...body });

const moderateReview = (user, reviewId, action) =>
  request(app)
    .put(`/api/admin/reviews/${reviewId}`)
    .set('Authorization', `Bearer ${tokenFor(user)}`)
    .send({ action });

const makeReviewFixture = async (bookingOptions = {}) => {
  const guest = await makeUser();
  const host = await makeUser('host');
  const listing = await makeListing(host);
  const booking = await makeBooking({ listing, guest, ...bookingOptions });
  return { guest, listing, booking };
};

beforeAll(async () => {
  mongoServer = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.createIndexes(),
    Listing.createIndexes(),
    Booking.createIndexes(),
    Review.createIndexes(),
  ]);
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  await Promise.all([
    AdminAuditLog.deleteMany({}),
    Review.deleteMany({}),
    Booking.deleteMany({}),
    Listing.deleteMany({}),
    User.deleteMany({}),
  ]);
  await Review.createIndexes();
});

describe('booking-based review eligibility', () => {
  test('rejects unauthenticated review submissions without creating a review', async () => {
    const { booking } = await makeReviewFixture();

    const response = await request(app)
      .post(`/api/reviews/${booking._id}`)
      .send({ rating: 4, comment: 'Good stay' });

    expect(response.status).toBe(401);
    expect(await Review.countDocuments({ booking: booking._id })).toBe(0);
  });

  test('allows the completed booking owner to submit and normalizes the comment', async () => {
    const { guest, booking, listing } = await makeReviewFixture();

    const response = await submitReview(guest, booking, { listingId: listing._id.toString() });
    const review = await Review.findOne({ booking: booking._id });
    const savedBooking = await Booking.findById(booking._id);

    expect(response.status).toBe(201);
    expect(review).toMatchObject({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 4,
      comment: 'A pleasant stay.',
    });
    expect(savedBooking.reviewed).toBe(true);
  });

  test('rejects a review submitted by someone other than the booking guest', async () => {
    const { booking } = await makeReviewFixture();
    const otherGuest = await makeUser();

    const response = await submitReview(otherGuest, booking);

    expect(response.status).toBe(403);
    expect(await Review.countDocuments()).toBe(0);
  });

  test.each([
    ['pending', 'paid'],
    ['confirmed', 'paid'],
    ['cancelled', 'paid'],
    ['completed', 'unpaid'],
    ['completed', 'refunded'],
    ['completed', 'failed'],
  ])('rejects booking state %s with payment state %s', async (status, paymentStatus) => {
    const { guest, booking } = await makeReviewFixture({ status, paymentStatus });

    const response = await submitReview(guest, booking);

    expect(response.status).toBe(400);
    expect(await Review.countDocuments()).toBe(0);
  });

  test('rejects a supplied listing ID that does not match the booking', async () => {
    const { guest, booking } = await makeReviewFixture();
    const otherListing = await makeListing(await makeUser('host'));

    const response = await submitReview(guest, booking, {
      listingId: otherListing._id.toString(),
    });

    expect(response.status).toBe(400);
    expect(await Review.countDocuments()).toBe(0);
  });

  test('returns conflict for an existing review and allows another booking for the same listing', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    expect((await submitReview(guest, booking)).status).toBe(201);

    const secondBooking = await makeBooking({ listing, guest });
    const duplicate = await submitReview(guest, booking);
    const secondReview = await submitReview(guest, secondBooking);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.message).toMatch(/already reviewed this booking/i);
    expect(secondReview.status).toBe(201);
    expect(await Review.countDocuments()).toBe(2);
  });

  test('allows only one of concurrent submissions for the same booking', async () => {
    const { guest, booking } = await makeReviewFixture();

    const responses = await Promise.all([
      submitReview(guest, booking),
      submitReview(guest, booking),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await Review.countDocuments({ booking: booking._id })).toBe(1);
  });
});

describe('listing rating aggregation', () => {
  test('aggregates approved ratings and count while preserving other listing fields', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    const secondBooking = await makeBooking({ listing, guest });
    const thirdBooking = await makeBooking({ listing, guest });

    const responses = await Promise.all([
      submitReview(guest, booking, { rating: 2 }),
      submitReview(guest, secondBooking, { rating: 4 }),
      submitReview(guest, thirdBooking, { rating: 5 }),
    ]);
    const updatedListing = await Listing.findById(listing._id);

    expect(responses.map((response) => response.status)).toEqual([201, 201, 201]);
    expect(updatedListing.averageRating).toBe(3.7);
    expect(updatedListing.reviewCount).toBe(3);
    expect(updatedListing.title).toBe('Review Test Stay');
    expect(updatedListing.pricePerNight).toBe(120);
    expect(updatedListing.ratingRevision).toBeUndefined();
  });

  test('resets average rating and count when no approved reviews remain', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    expect((await submitReview(guest, booking, { rating: 5 })).status).toBe(201);

    await Review.deleteMany({ listing: listing._id });
    await recalculateListingRating(listing._id);

    const updatedListing = await Listing.findById(listing._id);
    expect(updatedListing.averageRating).toBe(0);
    expect(updatedListing.reviewCount).toBe(0);
  });

  test('recalculates when the existing admin approval operation changes inclusion', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    const admin = await makeUser('admin');
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 5,
      comment: 'Admin approval test',
      isApproved: false,
    });

    const pendingPublicReviews = await request(app).get(`/api/reviews/listing/${listing._id}`);
    const approved = await moderateReview(admin, review._id, 'approve');
    const afterApproval = await Listing.findById(listing._id);
    const approvedPublicReviews = await request(app).get(`/api/reviews/listing/${listing._id}`);
    const rejected = await moderateReview(admin, review._id, 'reject');
    const afterRejection = await Listing.findById(listing._id);
    const rejectedPublicReviews = await request(app).get(`/api/reviews/listing/${listing._id}`);
    const unchangedReview = await Review.findById(review._id);

    expect(pendingPublicReviews.body).toHaveLength(0);
    expect(approved.status).toBe(200);
    expect(approved.body.review).not.toHaveProperty('moderationRevision');
    expect(afterApproval.averageRating).toBe(5);
    expect(afterApproval.reviewCount).toBe(1);
    expect(approvedPublicReviews.body.map(({ _id }) => _id)).toContain(review._id.toString());
    expect(rejected.status).toBe(200);
    expect(afterRejection.averageRating).toBe(0);
    expect(afterRejection.reviewCount).toBe(0);
    expect(rejectedPublicReviews.body).toHaveLength(0);
    expect(unchangedReview).toMatchObject({
      comment: 'Admin approval test',
      booking: booking._id,
      guest: guest._id,
      listing: listing._id,
      rating: 5,
    });
  });

  test('allows an admin to reject a pending review without including it in aggregates', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    const admin = await makeUser('admin');
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 5,
      comment: 'Pending review',
      isApproved: false,
    });

    const response = await moderateReview(admin, review._id, 'reject');
    const updatedListing = await Listing.findById(listing._id);

    expect(response.status).toBe(200);
    expect(response.body.review.isApproved).toBe(false);
    expect(updatedListing.averageRating).toBe(0);
    expect(updatedListing.reviewCount).toBe(0);
    expect((await request(app).get(`/api/reviews/listing/${listing._id}`)).body).toHaveLength(0);
  });

  test('reporting and unreporting an approved review preserves public inclusion and rating totals', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    const admin = await makeUser('admin');
    const submitted = await submitReview(guest, booking, { rating: 4 });
    const review = await Review.findOne({ booking: booking._id });

    const reported = await moderateReview(admin, review._id, 'report');
    const listingAfterReport = await Listing.findById(listing._id);
    const publicAfterReport = await request(app).get(`/api/reviews/listing/${listing._id}`);
    const unreported = await moderateReview(admin, review._id, 'unreport');
    const listingAfterUnreport = await Listing.findById(listing._id);

    expect(submitted.status).toBe(201);
    expect(reported.status).toBe(200);
    expect(listingAfterReport.averageRating).toBe(4);
    expect(listingAfterReport.reviewCount).toBe(1);
    expect(publicAfterReport.body.map(({ _id }) => _id)).toContain(review._id.toString());
    expect(unreported.status).toBe(200);
    expect(listingAfterUnreport.averageRating).toBe(4);
    expect(listingAfterUnreport.reviewCount).toBe(1);
  });

  test('rejects review moderation from hosts and from the guest who owns the review', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    const host = await makeUser('host');
    const reviewResponse = await submitReview(guest, booking);
    const review = await Review.findOne({ booking: booking._id });

    const hostAttempt = await moderateReview(host, review._id, 'reject');
    const guestAttempt = await moderateReview(guest, review._id, 'reject');
    const unchangedReview = await Review.findById(review._id);

    expect(reviewResponse.status).toBe(201);
    expect(hostAttempt.status).toBe(403);
    expect(guestAttempt.status).toBe(403);
    expect(unchangedReview.isApproved).toBe(true);
    expect(unchangedReview.guest).toEqual(guest._id);
    expect(unchangedReview.booking).toEqual(booking._id);
  });

  test('prevents an administrator from approving or rejecting their own review', async () => {
    const admin = await makeUser('admin');
    const listing = await makeListing(await makeUser('host'));
    const booking = await makeBooking({ listing, guest: admin });
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: admin._id,
      rating: 4,
      comment: 'Admin-owned review',
      isApproved: false,
    });

    const response = await moderateReview(admin, review._id, 'approve');

    expect(response.status).toBe(403);
    expect((await Review.findById(review._id)).isApproved).toBe(false);
  });

  test('rejects invalid moderation actions without changing the review', async () => {
    const { guest, booking, listing } = await makeReviewFixture();
    const admin = await makeUser('admin');
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 3,
      comment: 'Pending review',
      isApproved: false,
    });

    const response = await moderateReview(admin, review._id, 'delete');
    const unchangedReview = await Review.findById(review._id);

    expect(response.status).toBe(400);
    expect(unchangedReview.isApproved).toBe(false);
    expect(unchangedReview.comment).toBe('Pending review');
  });

  test('treats repeated approve and reject operations idempotently', async () => {
    const { guest, booking, listing } = await makeReviewFixture();
    const admin = await makeUser('admin');
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 4,
      comment: 'Pending review',
      isApproved: false,
    });

    const approveResponses = await Promise.all([
      moderateReview(admin, review._id, 'approve'),
      moderateReview(admin, review._id, 'approve'),
    ]);
    const afterApproval = await Listing.findById(listing._id);
    const rejectResponses = await Promise.all([
      moderateReview(admin, review._id, 'reject'),
      moderateReview(admin, review._id, 'reject'),
    ]);
    const afterRejection = await Listing.findById(listing._id);

    expect(approveResponses.map(({ status }) => status)).toEqual([200, 200]);
    expect(afterApproval.averageRating).toBe(4);
    expect(afterApproval.reviewCount).toBe(1);
    expect(rejectResponses.map(({ status }) => status)).toEqual([200, 200]);
    expect(afterRejection.averageRating).toBe(0);
    expect(afterRejection.reviewCount).toBe(0);
  });

  test('serializes conflicting concurrent moderation and leaves matching aggregates', async () => {
    const { guest, booking, listing } = await makeReviewFixture();
    const admin = await makeUser('admin');
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 5,
      comment: 'Pending review',
      isApproved: false,
    });

    const responses = await Promise.all([
      moderateReview(admin, review._id, 'approve'),
      moderateReview(admin, review._id, 'reject'),
    ]);
    const finalReview = await Review.findById(review._id);
    const finalListing = await Listing.findById(listing._id);

    expect(responses.every(({ status }) => status === 200 || status === 409)).toBe(true);
    expect(finalListing.averageRating).toBe(finalReview.isApproved ? 5 : 0);
    expect(finalListing.reviewCount).toBe(finalReview.isApproved ? 1 : 0);
  });

  test('returns an error when moderation saves but aggregate recalculation fails', async () => {
    const { guest, booking, listing } = await makeReviewFixture();
    const admin = await makeUser('admin');
    const review = await Review.create({
      listing: listing._id,
      booking: booking._id,
      guest: guest._id,
      rating: 5,
      comment: 'Pending review',
      isApproved: false,
    });
    const updateSpy = jest
      .spyOn(Listing, 'updateOne')
      .mockRejectedValueOnce(new Error('Simulated listing aggregate write failure'));

    let response;
    try {
      response = await moderateReview(admin, review._id, 'approve');
    } finally {
      updateSpy.mockRestore();
    }

    expect(response.status).toBe(500);
    expect((await Review.findById(review._id)).isApproved).toBe(true);
    await recalculateListingRating(listing._id);
    const updatedListing = await Listing.findById(listing._id);
    expect(updatedListing.averageRating).toBe(5);
    expect(updatedListing.reviewCount).toBe(1);
  });

  test('returns an error instead of success when the aggregate update fails', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    const updateSpy = jest
      .spyOn(Listing, 'updateOne')
      .mockRejectedValueOnce(new Error('Simulated listing aggregate write failure'));

    let response;
    try {
      response = await submitReview(guest, booking);
    } finally {
      updateSpy.mockRestore();
    }

    expect(response.status).toBe(500);
    expect(await Review.countDocuments({ listing: listing._id })).toBe(1);
    await recalculateListingRating(listing._id);
    const updatedListing = await Listing.findById(listing._id);
    expect(updatedListing.averageRating).toBe(4);
    expect(updatedListing.reviewCount).toBe(1);
  });

  test('keeps concurrent rating operations from overwriting newer aggregates', async () => {
    const { guest, listing, booking } = await makeReviewFixture();
    const bookings = await Promise.all(
      Array.from({ length: 7 }, () => makeBooking({ listing, guest }))
    );
    const ratings = [1, 2, 3, 4, 5, 4, 5];
    const responses = await Promise.all([
      submitReview(guest, booking, { rating: 1 }),
      ...bookings.map((item, index) => submitReview(guest, item, { rating: ratings[index] })),
    ]);
    const updatedListing = await Listing.findById(listing._id);

    expect(
      responses.map((response) => ({ status: response.status, message: response.body.message }))
    ).toEqual(Array(8).fill({ status: 201, message: undefined }));
    expect(updatedListing.averageRating).toBe(3.1);
    expect(updatedListing.reviewCount).toBe(8);
  });
});

describe('review input validation', () => {
  test.each(['5stars', 'Infinity', '', 0, 5.01, null, {}, []])(
    'rejects malformed or out-of-range rating %p',
    async (rating) => {
      const { guest, booking } = await makeReviewFixture();

      const response = await submitReview(guest, booking, { rating });

      expect(response.status).toBe(400);
      expect(await Review.countDocuments()).toBe(0);
    }
  );

  test.each([null, 4, {}, '   ', 'x'.repeat(1001)])(
    'rejects invalid comment %p',
    async (comment) => {
      const { guest, booking } = await makeReviewFixture();

      const response = await submitReview(guest, booking, { comment });

      expect(response.status).toBe(400);
      expect(await Review.countDocuments()).toBe(0);
    }
  );

  test('rejects malformed booking and listing identifiers before querying', async () => {
    const { guest, booking } = await makeReviewFixture();

    const invalidBooking = await request(app)
      .post('/api/reviews/not-an-object-id')
      .set('Authorization', `Bearer ${tokenFor(guest)}`)
      .send({ rating: 4, comment: 'Good stay' });
    const invalidListing = await submitReview(guest, booking, { listingId: 'not-an-object-id' });
    const invalidGetListing = await request(app).get('/api/reviews/listing/not-an-object-id');

    expect(invalidBooking.status).toBe(400);
    expect(invalidListing.status).toBe(400);
    expect(invalidGetListing.status).toBe(400);
    expect(await Review.countDocuments()).toBe(0);
  });

  test.each(['guest', 'booking', 'listing', 'isApproved', 'isReported', '_id', 'owner'])(
    'rejects client-supplied protected field %s',
    async (field) => {
      const { guest, booking } = await makeReviewFixture();

      const response = await submitReview(guest, booking, { [field]: new mongoose.Types.ObjectId() });

      expect(response.status).toBe(400);
      expect(await Review.countDocuments()).toBe(0);
    }
  );
});

describe('review booking index migration', () => {
  test('creates booking uniqueness and removes the old listing/guest unique index', async () => {
    await Review.collection.createIndex({ listing: 1, guest: 1 }, { unique: true });

    const result = await migrateReviewBookingIndex(Review);
    const indexes = await Review.collection.indexes();

    expect(result.legacyIndexesDropped).toContain('listing_1_guest_1');
    expect(indexes.some((index) => index.name === 'listing_1_guest_1')).toBe(false);
    expect(indexes.find((index) => index.name === 'booking_1_unique_objectid')).toMatchObject({
      unique: true,
      partialFilterExpression: { booking: { $type: 'objectId' } },
    });
  });

  test('stops on duplicate booking references without dropping indexes or deleting reviews', async () => {
    await Review.collection.dropIndex('booking_1_unique_objectid');
    const listingId = new mongoose.Types.ObjectId();
    const bookingId = new mongoose.Types.ObjectId();
    await Review.collection.insertMany([
      {
        _id: new mongoose.Types.ObjectId(),
        listing: listingId,
        guest: new mongoose.Types.ObjectId(),
        booking: bookingId,
        rating: 4,
        comment: 'Legacy one',
      },
      {
        _id: new mongoose.Types.ObjectId(),
        listing: listingId,
        guest: new mongoose.Types.ObjectId(),
        booking: bookingId,
        rating: 5,
        comment: 'Legacy two',
      },
    ]);
    await Review.collection.createIndex({ listing: 1, guest: 1 }, { unique: true });

    await expect(migrateReviewBookingIndex(Review)).rejects.toMatchObject({
      name: 'ReviewBookingIndexMigrationConflictError',
      duplicates: [expect.objectContaining({ bookingId: bookingId.toString(), count: 2 })],
      invalidReferences: [],
    });

    const indexes = await Review.collection.indexes();
    expect(await Review.collection.countDocuments()).toBe(2);
    expect(indexes.some((index) => index.name === 'listing_1_guest_1')).toBe(true);
    expect(indexes.some((index) => index.name === 'booking_1_unique_objectid')).toBe(false);
  });

  test('stops safely when a legacy booking reference is not an ObjectId', async () => {
    await Review.collection.dropIndex('booking_1_unique_objectid');
    await Review.collection.insertOne({
      listing: new mongoose.Types.ObjectId(),
      guest: new mongoose.Types.ObjectId(),
      booking: 'not-an-object-id',
      rating: 4,
      comment: 'Legacy review',
    });

    await expect(migrateReviewBookingIndex(Review)).rejects.toMatchObject({
      name: 'ReviewBookingIndexMigrationConflictError',
      duplicates: [],
      invalidReferences: [expect.objectContaining({ value: 'not-an-object-id' })],
    });

    const indexes = await Review.collection.indexes();
    expect(await Review.collection.countDocuments()).toBe(1);
    expect(indexes.some((index) => index.name === 'booking_1_unique_objectid')).toBe(false);
  });

  test('preserves legacy review documents without booking references', async () => {
    await Review.collection.insertMany([
      { listing: new mongoose.Types.ObjectId(), guest: new mongoose.Types.ObjectId(), rating: 4 },
      { listing: new mongoose.Types.ObjectId(), guest: new mongoose.Types.ObjectId(), rating: 3 },
    ]);

    await migrateReviewBookingIndex(Review);

    expect(await Review.collection.countDocuments()).toBe(2);
    expect(await Review.collection.countDocuments({ booking: { $exists: false } })).toBe(2);
  });
});
