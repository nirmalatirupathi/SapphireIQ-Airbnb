import mongoose from 'mongoose';

const MAX_PAGE = 10000;
const MAX_LIMIT = 100;
const DEFAULT_LIMIT = 25;

const listConfigurations = {
  users: {
    filters: {
      role: ['guest', 'host', 'admin'],
      status: ['active', 'suspended', 'inactive'],
      hostStatus: ['host', 'non_host'],
      verification: ['verified', 'unverified'],
    },
    sortFields: ['createdAt', 'name', 'email', 'role', 'isHost', 'isVerified'],
    search: true,
  },
  listings: {
    filters: { status: ['all', 'pending', 'approved', 'suspended'] },
    sortFields: ['createdAt', 'title', 'city', 'pricePerNight', 'averageRating'],
    search: true,
  },
  bookings: {
    filters: {
      status: ['pending', 'confirmed', 'cancelling', 'cancelled', 'completed', 'rejected'],
      paymentStatus: ['unpaid', 'paid', 'refunded', 'failed', 'expired', 'cancelled', 'refund_pending'],
    },
    idFilters: ['guestId', 'listingId'],
    dateFilters: ['checkInFrom', 'checkInTo'],
    sortFields: ['createdAt', 'checkIn', 'checkOut', 'totalPrice'],
    search: true,
  },
  payments: {
    filters: {
      status: ['pending', 'succeeded', 'failed', 'refunded', 'cancelled', 'expired', 'refund_pending'],
    },
    idFilters: ['bookingId', 'guestId'],
    dateFilters: ['createdFrom', 'createdTo'],
    sortFields: ['createdAt', 'amount', 'status', 'currency'],
    search: true,
    currency: true,
  },
  reviews: {
    filters: { status: ['all', 'pending', 'approved', 'rejected', 'reported'] },
    sortFields: ['createdAt', 'updatedAt', 'rating', 'isApproved', 'isReported'],
    search: true,
  },
};

const badRequest = (res, message) => res.status(400).json({ message });

const parsePositiveInteger = (value, { maximum, field }) => {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return { error: `${field} must be a positive integer` };
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed > maximum) {
    return { error: `${field} must not exceed ${maximum}` };
  }
  return { value: parsed };
};

const parseUtcDate = (value, field) => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return { error: `${field} must be a valid YYYY-MM-DD date` };
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return { error: `${field} must be a valid YYYY-MM-DD date` };
  }
  return { value };
};

export const validateAdminListQuery = (resource) => (req, res, next) => {
  const configuration = listConfigurations[resource];
  if (!configuration) return badRequest(res, 'Invalid admin list resource');

  const allowedFields = new Set([
    'page',
    'limit',
    'sort',
    'order',
    ...Object.keys(configuration.filters),
    ...(configuration.idFilters || []),
    ...(configuration.dateFilters || []),
    ...(configuration.currency ? ['currency'] : []),
    ...(configuration.search ? ['search'] : []),
  ]);
  if (Object.keys(req.query).some((field) => !allowedFields.has(field))) {
    return badRequest(res, 'Unsupported admin list filter');
  }

  const filters = {};
  for (const [field, values] of Object.entries(configuration.filters)) {
    if (req.query[field] === undefined) continue;
    const value = req.query[field];
    if (typeof value !== 'string' || !values.includes(value)) {
      return badRequest(res, `Invalid ${field} filter`);
    }
    filters[field] = value;
  }

  for (const field of configuration.idFilters || []) {
    if (req.query[field] === undefined) continue;
    if (
      typeof req.query[field] !== 'string' ||
      !mongoose.isObjectIdOrHexString(req.query[field])
    ) {
      return badRequest(res, `Invalid ${field}`);
    }
    filters[field] = req.query[field];
  }

  for (const field of configuration.dateFilters || []) {
    if (req.query[field] === undefined) continue;
    const parsedDate = parseUtcDate(req.query[field], field);
    if (parsedDate.error) return badRequest(res, parsedDate.error);
    filters[field] = parsedDate.value;
  }
  for (const [fromField, toField] of [
    ['checkInFrom', 'checkInTo'],
    ['createdFrom', 'createdTo'],
  ]) {
    if (
      filters[fromField] &&
      filters[toField] &&
      filters[fromField] > filters[toField]
    ) {
      return badRequest(res, `${fromField} must not be after ${toField}`);
    }
  }

  if (configuration.currency && req.query.currency !== undefined) {
    if (
      typeof req.query.currency !== 'string' ||
      !/^[a-zA-Z]{3}$/.test(req.query.currency)
    ) {
      return badRequest(res, 'Currency must be a three-letter code');
    }
    filters.currency = req.query.currency.toLowerCase();
  }

  let search;
  if (req.query.search !== undefined) {
    if (!configuration.search || typeof req.query.search !== 'string') {
      return badRequest(res, 'Invalid search query');
    }
    search = req.query.search.trim();
    if (
      !search ||
      search.length > 100 ||
      /[\u0000-\u001f\u007f]/.test(search)
    ) {
      return badRequest(res, 'Search must contain 1 to 100 printable characters');
    }
  }

  const pageResult = req.query.page === undefined
    ? { value: 1 }
    : parsePositiveInteger(req.query.page, { maximum: MAX_PAGE, field: 'page' });
  if (pageResult.error) return badRequest(res, pageResult.error);

  const limitResult = req.query.limit === undefined
    ? { value: DEFAULT_LIMIT }
    : parsePositiveInteger(req.query.limit, { maximum: MAX_LIMIT, field: 'limit' });
  if (limitResult.error) return badRequest(res, limitResult.error);

  const sort = req.query.sort === undefined ? 'createdAt' : req.query.sort;
  if (typeof sort !== 'string' || !configuration.sortFields.includes(sort)) {
    return badRequest(res, 'Invalid sort field');
  }

  const order = req.query.order === undefined ? 'desc' : req.query.order;
  if (typeof order !== 'string' || !['asc', 'desc'].includes(order)) {
    return badRequest(res, 'Invalid sort order');
  }

  req.adminListOptions = {
    page: pageResult.value,
    limit: limitResult.value,
    skip: (pageResult.value - 1) * limitResult.value,
    sort,
    order,
    filters,
    search,
  };
  next();
};

export const validateAdminStatsQuery = (req, res, next) => {
  if (Object.keys(req.query).length) {
    return badRequest(res, 'Admin stats does not accept query parameters');
  }
  next();
};

export const validateAdminAnalyticsQuery = (req, res, next) => {
  const allowedFields = new Set(['from', 'to', 'interval']);
  if (Object.keys(req.query).some((field) => !allowedFields.has(field))) {
    return badRequest(res, 'Unsupported analytics query parameter');
  }

  const hasFrom = req.query.from !== undefined;
  const hasTo = req.query.to !== undefined;
  if (hasFrom !== hasTo) {
    return badRequest(res, 'Both from and to dates are required when selecting a range');
  }

  const interval = req.query.interval === undefined ? 'daily' : req.query.interval;
  if (
    typeof interval !== 'string' ||
    !['daily', 'weekly', 'monthly'].includes(interval)
  ) {
    return badRequest(res, 'Interval must be daily, weekly, or monthly');
  }

  let from;
  let to;
  if (hasFrom) {
    const fromResult = parseUtcDate(req.query.from, 'from');
    const toResult = parseUtcDate(req.query.to, 'to');
    if (fromResult.error) return badRequest(res, fromResult.error);
    if (toResult.error) return badRequest(res, toResult.error);
    from = fromResult.value;
    to = toResult.value;
  } else {
    const today = new Date();
    const utcToday = new Date(Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate()
    ));
    const utcFrom = new Date(utcToday);
    utcFrom.setUTCDate(utcFrom.getUTCDate() - 29);
    from = utcFrom.toISOString().slice(0, 10);
    to = utcToday.toISOString().slice(0, 10);
  }

  if (from > to) {
    return badRequest(res, 'from must not be after to');
  }
  const start = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  const rangeDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
  if (rangeDays > 366) {
    return badRequest(res, 'Date range must not exceed 366 days');
  }
  end.setUTCDate(end.getUTCDate() + 1);

  req.adminAnalyticsRange = {
    from,
    to,
    interval,
    start,
    endExclusive: end,
  };
  next();
};

export const setAdminListHeaders = (res, { page, limit, total }) => {
  res.set({
    'X-Page': String(page),
    'X-Limit': String(limit),
    'X-Total-Count': String(total),
    'X-Total-Pages': String(Math.ceil(total / limit)),
  });
};
