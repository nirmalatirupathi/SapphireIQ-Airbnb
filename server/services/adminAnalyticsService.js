import Booking from '../models/Booking.js';
import Listing from '../models/Listing.js';
import Payment from '../models/Payment.js';
import Review from '../models/Review.js';
import User from '../models/User.js';

const utcDay = {
  $dateToString: {
    format: '%Y-%m-%d',
    date: '$createdAt',
    timezone: 'UTC',
  },
};

const hostCondition = {
  $or: [
    { $eq: ['$role', 'host'] },
    { $eq: ['$isHost', true] },
  ],
};

const publicListingCondition = {
  $and: [
    { $eq: ['$isApproved', true] },
    { $eq: ['$isAvailable', true] },
    { $ne: [{ $ifNull: ['$isSuspended', false] }, true] },
  ],
};

const pendingListingCondition = {
  $and: [
    { $ne: [{ $ifNull: ['$isApproved', false] }, true] },
    { $ne: [{ $ifNull: ['$isSuspended', false] }, true] },
  ],
};

const utcBucket = (day, interval) => {
  if (interval === 'daily') return day;
  if (interval === 'monthly') return day.slice(0, 7);

  const date = new Date(`${day}T00:00:00.000Z`);
  const daysSinceMonday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - daysSinceMonday);
  return date.toISOString().slice(0, 10);
};

const createSeries = ({ from, to, interval }) => {
  const buckets = new Map();
  const current = new Date(`${from}T00:00:00.000Z`);
  const last = new Date(`${to}T00:00:00.000Z`);
  while (current <= last) {
    const day = current.toISOString().slice(0, 10);
    const key = utcBucket(day, interval);
    if (!buckets.has(key)) {
      buckets.set(key, {
        period: key,
        newUsers: 0,
        newHosts: 0,
        newListings: 0,
        newBookings: 0,
        currentlyPaidBookingValue: 0,
        paymentRecordsCreated: 0,
        newReviews: 0,
      });
    }
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return buckets;
};

const addDailyValues = (series, rows, interval, fields) => {
  for (const row of rows) {
    const bucket = series.get(utcBucket(row._id, interval));
    if (!bucket) continue;
    for (const field of fields) {
      bucket[field] += Number(row[field] || 0);
    }
  }
};

const countMap = (rows) => Object.fromEntries(
  rows.map((row) => [row._id || 'unknown', row.count])
);

const buildDateMatch = ({ start, endExclusive }) => ({
  createdAt: { $gte: start, $lt: endExclusive },
});

export const getAdminAnalytics = async ({ range, asOf = new Date() }) => {
  const dateMatch = buildDateMatch(range);
  const [
    userResult,
    listingResult,
    bookingResult,
    paymentResult,
    reviewResult,
  ] = await Promise.all([
    User.aggregate([
      { $match: dateMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                newUsers: { $sum: 1 },
                newHosts: { $sum: { $cond: [hostCondition, 1, 0] } },
              },
            },
          ],
          daily: [
            {
              $group: {
                _id: utcDay,
                newUsers: { $sum: 1 },
                newHosts: { $sum: { $cond: [hostCondition, 1, 0] } },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    Listing.aggregate([
      { $match: dateMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                created: { $sum: 1 },
                currentlyApproved: { $sum: { $cond: [{ $eq: ['$isApproved', true] }, 1, 0] } },
                currentlyPublic: { $sum: { $cond: [publicListingCondition, 1, 0] } },
                currentlyPending: { $sum: { $cond: [pendingListingCondition, 1, 0] } },
                currentlySuspended: { $sum: { $cond: [{ $eq: ['$isSuspended', true] }, 1, 0] } },
              },
            },
          ],
          daily: [
            { $group: { _id: utcDay, newListings: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    Booking.aggregate([
      { $match: dateMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                created: { $sum: 1 },
                currentlyPaidBookingValue: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$paymentStatus', 'paid'] },
                          { $eq: [{ $toLower: { $ifNull: ['$currency', 'usd'] } }, 'usd'] },
                        ],
                      },
                      '$totalPrice',
                      0,
                    ],
                  },
                },
              },
            },
          ],
          bookingStatuses: [
            { $group: { _id: '$status', count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
          paymentStatuses: [
            { $group: { _id: '$paymentStatus', count: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
          daily: [
            {
              $group: {
                _id: utcDay,
                newBookings: { $sum: 1 },
                currentlyPaidBookingValue: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $eq: ['$paymentStatus', 'paid'] },
                          { $eq: [{ $toLower: { $ifNull: ['$currency', 'usd'] } }, 'usd'] },
                        ],
                      },
                      '$totalPrice',
                      0,
                    ],
                  },
                },
              },
            },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    Payment.aggregate([
      { $match: dateMatch },
      {
        $facet: {
          summary: [{ $count: 'recordsCreated' }],
          currentStatusByCurrency: [
            {
              $group: {
                _id: {
                  currency: { $toUpper: { $ifNull: ['$currency', 'usd'] } },
                  status: { $ifNull: ['$status', 'unknown'] },
                },
                count: { $sum: 1 },
                amount: { $sum: '$amount' },
              },
            },
            { $sort: { '_id.currency': 1, '_id.status': 1 } },
          ],
          daily: [
            { $group: { _id: utcDay, paymentRecordsCreated: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
    Review.aggregate([
      { $match: dateMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                created: { $sum: 1 },
                averageRating: { $avg: '$rating' },
                currentlyApproved: {
                  $sum: { $cond: [{ $eq: ['$isApproved', true] }, 1, 0] },
                },
                currentlyReported: {
                  $sum: { $cond: [{ $eq: ['$isReported', true] }, 1, 0] },
                },
                currentlyUnapprovedAndUnreported: {
                  $sum: {
                    $cond: [
                      {
                        $and: [
                          { $ne: [{ $ifNull: ['$isApproved', false] }, true] },
                          { $ne: [{ $ifNull: ['$isReported', false] }, true] },
                        ],
                      },
                      1,
                      0,
                    ],
                  },
                },
              },
            },
          ],
          daily: [
            { $group: { _id: utcDay, newReviews: { $sum: 1 } } },
            { $sort: { _id: 1 } },
          ],
        },
      },
    ]),
  ]);

  const users = userResult[0] || {};
  const listings = listingResult[0] || {};
  const bookings = bookingResult[0] || {};
  const payments = paymentResult[0] || {};
  const reviews = reviewResult[0] || {};
  const userSummary = users.summary?.[0] || {};
  const listingSummary = listings.summary?.[0] || {};
  const bookingSummary = bookings.summary?.[0] || {};
  const reviewSummary = reviews.summary?.[0] || {};
  const paymentRecordsCreated = payments.summary?.[0]?.recordsCreated || 0;
  const series = createSeries(range);

  addDailyValues(series, users.daily || [], range.interval, ['newUsers', 'newHosts']);
  addDailyValues(series, listings.daily || [], range.interval, ['newListings']);
  addDailyValues(
    series,
    bookings.daily || [],
    range.interval,
    ['newBookings', 'currentlyPaidBookingValue']
  );
  addDailyValues(series, payments.daily || [], range.interval, ['paymentRecordsCreated']);
  addDailyValues(series, reviews.daily || [], range.interval, ['newReviews']);

  return {
    range: {
      from: range.from,
      to: range.to,
      interval: range.interval,
    },
    asOf: asOf.toISOString(),
    users: {
      newUsers: userSummary.newUsers || 0,
      newHosts: userSummary.newHosts || 0,
    },
    listings: {
      created: listingSummary.created || 0,
      currentStatusSnapshot: {
        approved: listingSummary.currentlyApproved || 0,
        public: listingSummary.currentlyPublic || 0,
        pending: listingSummary.currentlyPending || 0,
        suspended: listingSummary.currentlySuspended || 0,
      },
    },
    bookings: {
      created: bookingSummary.created || 0,
      currentStatusSnapshot: {
        bookingStatuses: countMap(bookings.bookingStatuses || []),
        paymentStatuses: countMap(bookings.paymentStatuses || []),
      },
      grossPaidBookingValue: {
        amount: bookingSummary.currentlyPaidBookingValue || 0,
        currency: 'USD',
        basis: 'Bookings created in the selected range that are currently marked paid',
      },
    },
    payments: {
      recordsCreated: paymentRecordsCreated,
      currentStatusSnapshot: {
        asOf: asOf.toISOString(),
        basis: 'Current statuses of payment records created in the selected range; not payment events',
        byCurrencyAndStatus: (payments.currentStatusByCurrency || []).map((row) => ({
          currency: row._id.currency,
          status: row._id.status,
          count: row.count,
          amount: row.amount || 0,
        })),
      },
    },
    reviews: {
      created: reviewSummary.created || 0,
      averageRating: reviewSummary.averageRating || 0,
      currentStatusSnapshot: {
        approved: reviewSummary.currentlyApproved || 0,
        reported: reviewSummary.currentlyReported || 0,
        unapprovedAndUnreported: reviewSummary.currentlyUnapprovedAndUnreported || 0,
      },
    },
    financials: {
      grossPaidBookingValue: {
        amount: bookingSummary.currentlyPaidBookingValue || 0,
        currency: 'USD',
        basis: 'Bookings created in the selected range that are currently marked paid',
      },
      platformRevenue: {
        amount: null,
        currency: null,
        status: 'not_tracked',
      },
    },
    timeSeries: [...series.values()],
  };
};
