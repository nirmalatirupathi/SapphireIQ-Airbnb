import mongoose from 'mongoose';
import { asyncHandler } from '../middleware/errorHandler.js';
import {
  setAdminListHeaders,
} from '../middleware/adminListValidation.js';
import User from '../models/User.js';
import Listing from '../models/Listing.js';
import Booking from '../models/Booking.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import AdminAuditLog from '../models/AdminAuditLog.js';
import { recalculateListingRating } from '../services/reviewRatingService.js';
import { getAdminAnalytics } from '../services/adminAnalyticsService.js';

const USER_RESPONSE_FIELDS =
  'name email role isHost isVerified isSuspended isActive avatar createdAt updatedAt lastLogin';
const MAX_REASON_LENGTH = 500;

const validId = (id) => mongoose.isObjectIdOrHexString(id);

const parseMutationBody = (body, allowedFields, message) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: message };
  }
  if (Object.keys(body).some((field) => !allowedFields.includes(field))) {
    return { error: message };
  }
  if (
    body.reason !== undefined &&
    (typeof body.reason !== 'string' || body.reason.trim().length > MAX_REASON_LENGTH)
  ) {
    return { error: 'Reason must be a string of 500 characters or fewer' };
  }
  return { reason: body.reason?.trim() || '' };
};

const recordAdminAction = async ({
  req,
  action,
  entityType,
  entityId,
  reason,
  session,
}) => {
  const [auditRecord] = await AdminAuditLog.create([{
    admin: req.user._id,
    action,
    entityType,
    entityId,
    reason,
  }], { session });
  return auditRecord;
};

const withAdminTransaction = async (operation) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await operation(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
};

const toAdminListingResponse = (listing) => {
  const value = listing.toObject();
  return {
    _id: value._id,
    host: value.host,
    title: value.title,
    description: value.description,
    city: value.city,
    country: value.country,
    pricePerNight: value.pricePerNight,
    currency: value.currency || 'usd',
    coverImage: value.coverImage,
    images: (value.images || []).map(({ url, alt }) => ({ url, alt })),
    isAvailable: value.isAvailable,
    isApproved: value.isApproved,
    isSuspended: value.isSuspended,
    createdAt: value.createdAt,
  };
};

const stableSort = ({ sort, order }) => ({
  [sort]: order === 'asc' ? 1 : -1,
  _id: order === 'asc' ? 1 : -1,
});

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const setListMetadata = (res, options, total) =>
  setAdminListHeaders(res, { page: options.page, limit: options.limit, total });

const getStats = asyncHandler(async (req, res) => {
  const totalUsers = await User.countDocuments();
  const totalHosts = await User.countDocuments({ role: 'host' });
  const totalListings = await Listing.countDocuments();
  const approvedListings = await Listing.countDocuments({ isApproved: true });
  const totalBookings = await Booking.countDocuments();
  const revenueByCurrency = await Booking.aggregate([
    { $match: { paymentStatus: 'paid' } },
    {
      $group: {
        _id: { $toLower: { $ifNull: ['$currency', 'usd'] } },
        total: { $sum: '$totalPrice' },
      },
    },
  ]);
  res.json({
    totalUsers,
    totalHosts,
    totalListings,
    approvedListings,
    totalBookings,
    totalRevenue: revenueByCurrency.find(({ _id }) => _id === 'usd')?.total || 0,
  });
});

const getAnalytics = asyncHandler(async (req, res) => {
  const analytics = await getAdminAnalytics({ range: req.adminAnalyticsRange });
  res.json(analytics);
});

const getUsers = asyncHandler(async (req, res) => {
  const options = req.adminListOptions;
  const clauses = [];
  if (options.filters.role) clauses.push({ role: options.filters.role });
  if (options.filters.status === 'active') {
    clauses.push({ isSuspended: false, isActive: true });
  } else if (options.filters.status === 'suspended') {
    clauses.push({ isSuspended: true });
  } else if (options.filters.status === 'inactive') {
    clauses.push({ isActive: false });
  }
  if (options.filters.hostStatus === 'host') {
    clauses.push({ $or: [{ isHost: true }, { role: 'host' }] });
  } else if (options.filters.hostStatus === 'non_host') {
    clauses.push({ $nor: [{ isHost: true }, { role: 'host' }] });
  }
  if (options.filters.verification === 'verified') clauses.push({ isVerified: true });
  if (options.filters.verification === 'unverified') clauses.push({ isVerified: { $ne: true } });
  if (options.search) {
    const matcher = new RegExp(escapeRegex(options.search), 'i');
    clauses.push({ $or: [{ name: matcher }, { email: matcher }] });
  }
  const query = clauses.length ? { $and: clauses } : {};

  const [users, total] = await Promise.all([
    User.find(query)
      .select(USER_RESPONSE_FIELDS)
      .sort(stableSort(options))
      .skip(options.skip)
      .limit(options.limit),
    User.countDocuments(query),
  ]);
  setListMetadata(res, options, total);
  res.json(users);
});

const suspendUser = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid user ID' });
  if (req.params.id.toLowerCase() === req.user._id.toString().toLowerCase()) {
    return res.status(403).json({ message: 'Administrators cannot suspend their own account' });
  }

  const body = req.body === undefined ? {} : req.body;
  const mutation = parseMutationBody(body, ['action', 'reason'], 'Invalid user status request');
  if (mutation.error) return res.status(400).json({ message: mutation.error });
  if (body.action === undefined && Object.keys(body).length > 0) {
    return res.status(400).json({ message: 'Action must be suspend or reactivate' });
  }
  if (body.action !== undefined && !['suspend', 'reactivate'].includes(body.action)) {
    return res.status(400).json({ message: 'Action must be suspend or reactivate' });
  }

  const result = await withAdminTransaction(async (session) => {
    const user = await User.findById(req.params.id).session(session);
    if (!user) return { status: 404, body: { message: 'User not found' } };
    if (user.role === 'admin') {
      return { status: 400, body: { message: 'Cannot suspend admin' } };
    }

    const currentState = Boolean(user.isSuspended);
    const desiredState = body.action === undefined
      ? !currentState
      : body.action === 'suspend';
    if (currentState === desiredState) {
      return {
        status: 200,
        body: {
          message: `User ${desiredState ? 'suspended' : 'reactivated'}`,
          isSuspended: desiredState,
        },
      };
    }

    const stateConditions = [{ isSuspended: currentState }];
    if (!currentState) stateConditions.push({ isSuspended: { $exists: false } });
    const updatedUser = await User.findOneAndUpdate(
      { _id: user._id, role: { $ne: 'admin' }, $or: stateConditions },
      { $set: { isSuspended: desiredState } },
      { new: true, runValidators: true, session }
    );
    if (!updatedUser) {
      return {
        status: 409,
        body: { message: 'User status changed; retry the action' },
      };
    }

    const action = desiredState ? 'suspend' : 'reactivate';
    await recordAdminAction({
      req,
      action,
      entityType: 'user',
      entityId: updatedUser._id,
      reason: mutation.reason,
      session,
    });
    return {
      status: 200,
      body: {
        message: `User ${desiredState ? 'suspended' : 'reactivated'}`,
        isSuspended: desiredState,
      },
    };
  });
  res.status(result.status).json(result.body);
});

const getAllListings = asyncHandler(async (req, res) => {
  const options = req.adminListOptions;
  const clauses = [];
  if (options.filters.status === 'pending') {
    clauses.push({ isApproved: { $ne: true }, isSuspended: { $ne: true } });
  } else if (options.filters.status === 'approved') {
    clauses.push({ isApproved: true, isSuspended: { $ne: true } });
  } else if (options.filters.status === 'suspended') {
    clauses.push({ isSuspended: true });
  }
  if (options.search) {
    const matcher = new RegExp(escapeRegex(options.search), 'i');
    const matchingHosts = await User.find({
      $or: [{ name: matcher }, { email: matcher }],
    }).distinct('_id');
    clauses.push({
      $or: [
        { title: matcher },
        { city: matcher },
        { host: { $in: matchingHosts } },
      ],
    });
  }
  const query = clauses.length ? { $and: clauses } : {};

  const [listings, total] = await Promise.all([
    Listing.find(query)
      .select(
        'host title description city country pricePerNight currency coverImage images.url images.alt isAvailable isApproved isSuspended createdAt'
      )
      .populate('host', 'name email')
      .sort(stableSort(options))
      .skip(options.skip)
      .limit(options.limit),
    Listing.countDocuments(query),
  ]);
  const moderationRecords = listings.length
    ? await AdminAuditLog.aggregate([
      {
        $match: {
          entityType: 'listing',
          entityId: { $in: listings.map((listing) => listing._id) },
        },
      },
      { $sort: { timestamp: -1, _id: -1 } },
      {
        $group: {
          _id: '$entityId',
          action: { $first: '$action' },
          reason: { $first: '$reason' },
          timestamp: { $first: '$timestamp' },
        },
      },
    ])
    : [];
  const moderationByListing = new Map(
    moderationRecords.map((record) => [record._id.toString(), {
      action: record.action,
      reason: record.reason,
      timestamp: record.timestamp,
    }])
  );
  setListMetadata(res, options, total);
  res.json(listings.map((listing) => ({
    ...toAdminListingResponse(listing),
    moderation: moderationByListing.get(listing._id.toString()) || null,
  })));
});

const approveListing = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid listing ID' });
  const body = req.body || {};
  const mutation = parseMutationBody(body, ['action', 'reason'], 'Invalid listing moderation request');
  if (
    mutation.error ||
    typeof body.action !== 'string' ||
    !['approve', 'reject', 'suspend', 'reactivate'].includes(body.action)
  ) {
    return res.status(400).json({ message: mutation.error || 'Invalid listing moderation action' });
  }

  const result = await withAdminTransaction(async (session) => {
    const listing = await Listing.findById(req.params.id).session(session);
    if (!listing) return { status: 404, body: { message: 'Listing not found' } };

    const currentState = {
      isApproved: Boolean(listing.isApproved),
      isSuspended: Boolean(listing.isSuspended),
    };
    const targetStates = {
      approve: { isApproved: true, isSuspended: false },
      reject: { isApproved: false, isSuspended: true },
      suspend: { isApproved: true, isSuspended: true },
      reactivate: { isApproved: true, isSuspended: false },
    };
    const labels = {
      approve: 'approved',
      reject: 'rejected',
      suspend: 'suspended',
      reactivate: 'reactivated',
    };
    const targetState = targetStates[body.action];
    const alreadyAtTarget = Object.keys(targetState).every(
      (field) => currentState[field] === targetState[field]
    );
    if (alreadyAtTarget) {
      return {
        status: 200,
        body: {
          message: `Listing ${labels[body.action]}`,
          listing: toAdminListingResponse(listing),
        },
      };
    }

    const validTransition = {
      approve: !currentState.isApproved,
      reject: !currentState.isApproved && !currentState.isSuspended,
      suspend: currentState.isApproved && !currentState.isSuspended,
      reactivate: currentState.isApproved && currentState.isSuspended,
    }[body.action];
    if (!validTransition) {
      return {
        status: 409,
        body: { message: `Cannot ${body.action} a listing in its current moderation state` },
      };
    }

    const stateConditions = Object.entries(currentState).map(([field, value]) => {
      const matchesValue = [{ [field]: value }];
      if (!value) matchesValue.push({ [field]: { $exists: false } });
      return { $or: matchesValue };
    });
    let updatedListing = await Listing.findOneAndUpdate(
      { _id: listing._id, $and: stateConditions },
      { $set: targetState },
      { new: true, runValidators: true, session }
    );
    if (!updatedListing) {
      updatedListing = await Listing.findById(listing._id).session(session);
      if (!updatedListing) {
        return { status: 404, body: { message: 'Listing not found' } };
      }
      const nowAtTarget = Object.keys(targetState).every(
        (field) => Boolean(updatedListing[field]) === targetState[field]
      );
      if (!nowAtTarget) {
        return {
          status: 409,
          body: { message: 'Listing status changed; retry the action' },
        };
      }
      return {
        status: 200,
        body: {
          message: `Listing ${labels[body.action]}`,
          listing: toAdminListingResponse(updatedListing),
        },
      };
    }

    await recordAdminAction({
      req,
      action: body.action,
      entityType: 'listing',
      entityId: updatedListing._id,
      reason: mutation.reason,
      session,
    });
    return {
      status: 200,
      body: {
        message: `Listing ${labels[body.action]}`,
        listing: toAdminListingResponse(updatedListing),
      },
    };
  });
  res.status(result.status).json(result.body);
});

const getAllBookings = asyncHandler(async (req, res) => {
  const options = req.adminListOptions;
  const clauses = [];
  const { filters } = options;
  if (filters.status) clauses.push({ status: filters.status });
  if (filters.paymentStatus) clauses.push({ paymentStatus: filters.paymentStatus });
  if (filters.guestId) clauses.push({ guest: filters.guestId });
  if (filters.listingId) clauses.push({ listing: filters.listingId });
  if (filters.checkInFrom || filters.checkInTo) {
    const checkIn = {};
    if (filters.checkInFrom) {
      checkIn.$gte = new Date(`${filters.checkInFrom}T00:00:00.000Z`);
    }
    if (filters.checkInTo) {
      const inclusiveEnd = new Date(`${filters.checkInTo}T00:00:00.000Z`);
      inclusiveEnd.setUTCDate(inclusiveEnd.getUTCDate() + 1);
      checkIn.$lt = inclusiveEnd;
    }
    clauses.push({ checkIn });
  }
  if (options.search) {
    const matcher = new RegExp(escapeRegex(options.search), 'i');
    const [matchingGuests, matchingListings] = await Promise.all([
      User.find({ $or: [{ name: matcher }, { email: matcher }] }).distinct('_id'),
      Listing.find({ $or: [{ title: matcher }, { city: matcher }] }).distinct('_id'),
    ]);
    const searchConditions = [];
    if (mongoose.isObjectIdOrHexString(options.search)) {
      searchConditions.push({ _id: options.search });
    }
    if (matchingGuests.length) searchConditions.push({ guest: { $in: matchingGuests } });
    if (matchingListings.length) searchConditions.push({ listing: { $in: matchingListings } });
    if (searchConditions.length) clauses.push({ $or: searchConditions });
    else clauses.push({ _id: { $exists: false } });
  }
  const query = clauses.length ? { $and: clauses } : {};

  const [bookings, total] = await Promise.all([
    Booking.find(query)
      .select(
        'listing guest checkIn checkOut guests nights pricePerNight subtotal cleaningFee serviceFee totalPrice currency status paymentStatus createdAt updatedAt'
      )
      .populate('listing', 'title city currency')
      .populate('guest', 'name email')
      .sort(stableSort(options))
      .skip(options.skip)
      .limit(options.limit),
    Booking.countDocuments(query),
  ]);
  setListMetadata(res, options, total);
  res.json(bookings);
});

const PAYMENT_TO_BOOKING_STATUS = {
  pending: 'unpaid',
  succeeded: 'paid',
  failed: 'failed',
  refunded: 'refunded',
  cancelled: 'cancelled',
  expired: 'expired',
  refund_pending: 'refund_pending',
};

const getAllPayments = asyncHandler(async (req, res) => {
  const options = req.adminListOptions;
  const { filters } = options;
  const clauses = [];
  if (filters.status) clauses.push({ status: filters.status });
  if (filters.currency) clauses.push({ currency: filters.currency });
  if (filters.bookingId) clauses.push({ booking: filters.bookingId });
  if (filters.guestId) clauses.push({ user: filters.guestId });
  if (filters.createdFrom || filters.createdTo) {
    const createdAt = {};
    if (filters.createdFrom) {
      createdAt.$gte = new Date(`${filters.createdFrom}T00:00:00.000Z`);
    }
    if (filters.createdTo) {
      const inclusiveEnd = new Date(`${filters.createdTo}T00:00:00.000Z`);
      inclusiveEnd.setUTCDate(inclusiveEnd.getUTCDate() + 1);
      createdAt.$lt = inclusiveEnd;
    }
    clauses.push({ createdAt });
  }
  if (options.search) {
    const matcher = new RegExp(escapeRegex(options.search), 'i');
    const [matchingUsers, matchingListings] = await Promise.all([
      User.find({ $or: [{ name: matcher }, { email: matcher }] }).distinct('_id'),
      Listing.find({ $or: [{ title: matcher }, { city: matcher }] }).distinct('_id'),
    ]);
    const matchingBookingClauses = [];
    if (mongoose.isObjectIdOrHexString(options.search)) {
      matchingBookingClauses.push({ _id: options.search });
    }
    if (matchingUsers.length) matchingBookingClauses.push({ guest: { $in: matchingUsers } });
    if (matchingListings.length) matchingBookingClauses.push({ listing: { $in: matchingListings } });
    const matchingBookings = matchingBookingClauses.length
      ? await Booking.find({ $or: matchingBookingClauses }).distinct('_id')
      : [];
    const searchConditions = [
      { currency: matcher },
      { status: matcher },
    ];
    if (mongoose.isObjectIdOrHexString(options.search)) {
      searchConditions.push({ _id: options.search });
    }
    if (matchingUsers.length) searchConditions.push({ user: { $in: matchingUsers } });
    if (matchingBookings.length) searchConditions.push({ booking: { $in: matchingBookings } });
    clauses.push({ $or: searchConditions });
  }
  const query = clauses.length ? { $and: clauses } : {};

  const [payments, total] = await Promise.all([
    Payment.find(query)
      .select('booking amount currency status createdAt updatedAt')
      .populate({
        path: 'booking',
        select: 'listing guest checkIn checkOut totalPrice currency status paymentStatus createdAt',
        populate: [
          { path: 'listing', select: 'title city' },
          { path: 'guest', select: 'name email' },
        ],
      })
      .sort(stableSort(options))
      .skip(options.skip)
      .limit(options.limit),
    Payment.countDocuments(query),
  ]);
  setListMetadata(res, options, total);
  res.json(payments.map((payment) => {
    const result = payment.toObject();
    const bookingStatus = result.booking?.paymentStatus ?? null;
    result.bookingPaymentStatus = bookingStatus;
    result.statusMismatch =
      !result.booking ||
      PAYMENT_TO_BOOKING_STATUS[result.status] !== bookingStatus;
    return result;
  }));
});

const getAllReviews = asyncHandler(async (req, res) => {
  const options = req.adminListOptions;
  const clauses = [];
  const status = options.filters.status;
  let rejectedReviewIds = [];
  if (status === 'pending' || status === 'rejected') {
    rejectedReviewIds = await AdminAuditLog.distinct('entityId', {
      entityType: 'review',
      action: 'reject',
    });
  }
  if (status === 'pending') {
    clauses.push({ isApproved: false, isReported: { $ne: true } });
    clauses.push({ _id: { $nin: rejectedReviewIds } });
  } else if (status === 'approved') {
    clauses.push({ isApproved: true, isReported: { $ne: true } });
  } else if (status === 'rejected') {
    clauses.push({
      isApproved: false,
      isReported: { $ne: true },
      _id: { $in: rejectedReviewIds },
    });
  } else if (status === 'reported') {
    clauses.push({ isReported: true });
  }

  if (options.search) {
    const matcher = new RegExp(escapeRegex(options.search), 'i');
    const [matchingGuests, matchingListings] = await Promise.all([
      User.find({ $or: [{ name: matcher }, { email: matcher }] }).distinct('_id'),
      Listing.find({ $or: [{ title: matcher }, { city: matcher }] }).distinct('_id'),
    ]);
    const searchConditions = [{ comment: matcher }];
    if (mongoose.isObjectIdOrHexString(options.search)) {
      searchConditions.push(
        { _id: options.search },
        { booking: options.search }
      );
    }
    if (matchingGuests.length) searchConditions.push({ guest: { $in: matchingGuests } });
    if (matchingListings.length) searchConditions.push({ listing: { $in: matchingListings } });
    clauses.push({ $or: searchConditions });
  }
  const query = clauses.length ? { $and: clauses } : {};

  const [reviews, total] = await Promise.all([
    Review.find(query)
      .select('listing guest rating comment isReported isApproved createdAt updatedAt')
      .populate('listing', 'title city')
      .populate('guest', 'name')
      .sort(stableSort(options))
      .skip(options.skip)
      .limit(options.limit),
    Review.countDocuments(query),
  ]);
  if (reviews.length && status !== 'pending' && status !== 'rejected') {
    rejectedReviewIds = await AdminAuditLog.distinct('entityId', {
      entityType: 'review',
      action: 'reject',
      entityId: { $in: reviews.map((review) => review._id) },
    });
  }
  const rejectedSet = new Set(rejectedReviewIds.map((id) => id.toString()));
  setListMetadata(res, options, total);
  res.json(reviews.map((review) => {
    const result = review.toObject();
    const rejected = rejectedSet.has(review._id.toString());
    result.isRejected = rejected;
    result.moderationStatus = review.isReported
      ? 'reported'
      : rejected
        ? 'rejected'
        : review.isApproved
          ? 'approved'
          : 'pending';
    return result;
  }));
});

const manageReview = asyncHandler(async (req, res) => {
  if (!validId(req.params.id)) {
    return res.status(400).json({ message: 'Invalid review ID' });
  }
  const mutation = parseMutationBody(req.body, ['action', 'reason'], 'Invalid review moderation request');
  if (mutation.error || typeof req.body?.action !== 'string') {
    return res.status(400).json({ message: mutation.error || 'Invalid review moderation request' });
  }

  const { action } = req.body;
  const moderationActions = {
    approve: { field: 'isApproved', value: true, affectsRating: true },
    reject: { field: 'isApproved', value: false, affectsRating: true },
    report: { field: 'isReported', value: true, affectsRating: false },
    unreport: { field: 'isReported', value: false, affectsRating: false },
  };
  const moderation = moderationActions[action];
  if (!moderation) {
    return res.status(400).json({ message: 'Invalid review moderation action' });
  }

  const result = await withAdminTransaction(async (session) => {
    const review = await Review.findById(req.params.id)
      .select('+moderationRevision')
      .session(session);
    if (!review) return { status: 404, body: { message: 'Review not found' } };
    if (moderation.affectsRating && review.guest.equals(req.user._id)) {
      return {
        status: 403,
        body: { message: 'Administrators cannot moderate their own reviews' },
      };
    }

    const revisionConditions =
      review.moderationRevision === undefined
        ? [{ moderationRevision: { $exists: false } }]
        : [{ moderationRevision: review.moderationRevision }];
    const stateConditions = [{ [moderation.field]: review[moderation.field] }];
    if (
      (moderation.field === 'isApproved' && review[moderation.field] === true) ||
      (moderation.field === 'isReported' && review[moderation.field] === false)
    ) {
      stateConditions.push({ [moderation.field]: { $exists: false } });
    }

    let updatedReview = await Review.findOneAndUpdate(
      {
        _id: review._id,
        $and: [{ $or: stateConditions }, { $or: revisionConditions }],
      },
      {
        $set: { [moderation.field]: moderation.value },
        $inc: { moderationRevision: 1 },
      },
      { new: true, runValidators: true, session }
    ).select('+moderationRevision');
    let changed = Boolean(updatedReview);

    if (!updatedReview) {
      updatedReview = await Review.findById(req.params.id)
        .select('+moderationRevision')
        .session(session);
      if (!updatedReview) {
        return { status: 404, body: { message: 'Review not found' } };
      }
      if (updatedReview[moderation.field] !== moderation.value) {
        return {
          status: 409,
          body: { message: 'Review moderation state changed; retry the action' },
        };
      }
    }

    if (changed) {
      await recordAdminAction({
        req,
        action,
        entityType: 'review',
        entityId: updatedReview._id,
        reason: mutation.reason,
        session,
      });
    }

    const responseReview = updatedReview.toObject();
    delete responseReview.moderationRevision;
    return {
      status: 200,
      listingId: updatedReview.listing,
      body: { review: responseReview },
      changed,
    };
  });
  if (result.status !== 200) return res.status(result.status).json(result.body);
  if (moderation.affectsRating) {
    await recalculateListingRating(result.listingId);
  }

  const actionLabels = {
    approve: 'approved',
    reject: 'rejected',
    report: 'reported',
    unreport: 'unreported',
  };
  res.json({
    message: `Review ${actionLabels[action]}`,
    review: result.body.review,
  });
});

export {
  getStats, getAnalytics, getUsers, suspendUser, getAllListings, approveListing,
  getAllBookings, getAllPayments, getAllReviews, manageReview,
};
