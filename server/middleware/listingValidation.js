const createFields = new Set([
  'title',
  'description',
  'propertyType',
  'address',
  'city',
  'state',
  'country',
  'zipCode',
  'pricePerNight',
  'currency',
  'cleaningFee',
  'serviceFee',
  'capacity',
  'bedrooms',
  'bathrooms',
  'amenities',
  'cancellationPolicy',
  'checkInTime',
  'checkOutTime',
  'lat',
  'lng',
]);

const updateFields = new Set([...createFields, 'isAvailable', 'retainedImageIds']);
const requiredCreateFields = [
  'title',
  'description',
  'propertyType',
  'address',
  'city',
  'country',
  'pricePerNight',
  'capacity',
  'bedrooms',
  'bathrooms',
];

const stringRules = {
  title: { maxLength: 200 },
  description: { maxLength: 3000 },
  propertyType: { values: ['apartment', 'house', 'villa', 'cabin', 'cottage', 'studio', 'bungalow', 'other'] },
  address: { maxLength: 300 },
  city: { maxLength: 100 },
  state: { maxLength: 100 },
  country: { maxLength: 100 },
  zipCode: { maxLength: 20 },
  currency: { values: ['inr', 'usd', 'eur', 'gbp', 'aed', 'cad', 'aud'] },
  cancellationPolicy: { values: ['flexible', 'moderate', 'strict'] },
  checkInTime: { pattern: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
  checkOutTime: { pattern: /^(?:[01]\d|2[0-3]):[0-5]\d$/ },
};

const numberRules = {
  pricePerNight: { min: 0 },
  cleaningFee: { min: 0 },
  serviceFee: { min: 0 },
  capacity: { min: 1, max: 20, integer: true },
  bedrooms: { min: 0, max: 20, integer: true },
  bathrooms: { min: 0, max: 20, integer: true },
};

const DEFAULT_LISTING_PAGE = 1;
const DEFAULT_LISTING_LIMIT = 12;
const MAX_LISTING_PAGE = 1000000;
const MAX_LISTING_LIMIT = 50;
const LISTING_CURRENCIES = new Set(['inr', 'usd', 'eur', 'gbp', 'aed', 'cad', 'aud']);
const LISTING_SORTS = new Set([
  'newest',
  'price_asc',
  'price_desc',
  'rating_desc',
  '-createdAt',
  '-averageRating',
]);

const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

const addError = (errors, field, message) => {
  errors.push({ field, message });
};

const parseNumber = (value) => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseAmenities = (value) => {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value !== 'string') {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return [];
  }
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  return [trimmed];
};

const isBlank = (value) => typeof value === 'string' && value.trim() === '';

const validateListingInput = (mode) => (req, res, next) => {
  const body = req.body || {};
  const fields = mode === 'create' ? createFields : updateFields;
  const errors = [];
  const normalized = {};

  Object.keys(body).forEach((field) => {
    if (!fields.has(field)) {
      addError(errors, field, 'is not allowed');
    }
  });

  if (mode === 'create') {
    requiredCreateFields.forEach((field) => {
      if (!hasOwn(body, field) || isBlank(body[field])) {
        addError(errors, field, 'is required');
      }
    });
  }

  Object.entries(stringRules).forEach(([field, rule]) => {
    if (!hasOwn(body, field)) {
      return;
    }
    const value = body[field];
    if (typeof value !== 'string') {
      addError(errors, field, 'must be a string');
      return;
    }
    const trimmed = value.trim();
    const normalizedValue = field === 'currency' ? trimmed.toLowerCase() : trimmed;
    if (!trimmed && requiredCreateFields.includes(field)) {
      if (mode === 'update') {
        addError(errors, field, 'must not be empty');
      }
      return;
    }
    if (rule.maxLength && trimmed.length > rule.maxLength) {
      addError(errors, field, `must be at most ${rule.maxLength} characters`);
      return;
    }
    if (rule.values && !rule.values.includes(normalizedValue)) {
      addError(errors, field, 'has an unsupported value');
      return;
    }
    if (rule.pattern && !rule.pattern.test(trimmed)) {
      addError(errors, field, 'must use HH:MM format');
      return;
    }
    normalized[field] = normalizedValue;
  });

  Object.entries(numberRules).forEach(([field, rule]) => {
    if (!hasOwn(body, field)) {
      return;
    }
    if (field === 'lat' || field === 'lng') {
      return;
    }
    const value = parseNumber(body[field]);
    if (value === null) {
      addError(errors, field, 'must be a valid number');
      return;
    }
    if (rule.min !== undefined && value < rule.min) {
      addError(errors, field, `must be at least ${rule.min}`);
    } else if (rule.max !== undefined && value > rule.max) {
      addError(errors, field, `must be at most ${rule.max}`);
    } else if (rule.integer && !Number.isInteger(value)) {
      addError(errors, field, 'must be a whole number');
    }
    if (
      ['pricePerNight', 'cleaningFee', 'serviceFee'].includes(field) &&
      Math.abs(value * 100 - Math.round(value * 100)) > 1e-7
    ) {
      addError(errors, field, 'must have no more than 2 decimal places');
    }
    normalized[field] = value;
  });

  if (hasOwn(body, 'amenities')) {
    const amenities = parseAmenities(body.amenities);
    if (!Array.isArray(amenities)) {
      addError(errors, 'amenities', 'must be an array of strings or a JSON-encoded array');
    } else if (amenities.length > 50) {
      addError(errors, 'amenities', 'must contain no more than 50 items');
    } else {
      const normalizedAmenities = [];
      amenities.forEach((amenity, index) => {
        if (typeof amenity !== 'string' || !amenity.trim() || amenity.trim().length > 80) {
          addError(errors, `amenities[${index}]`, 'must be a non-empty string of at most 80 characters');
        } else {
          normalizedAmenities.push(amenity.trim());
        }
      });
      normalized.amenities = normalizedAmenities;
    }
  }

  if (hasOwn(body, 'isAvailable')) {
    if (body.isAvailable === true || body.isAvailable === 'true') {
      normalized.isAvailable = true;
    } else if (body.isAvailable === false || body.isAvailable === 'false') {
      normalized.isAvailable = false;
    } else {
      addError(errors, 'isAvailable', 'must be a boolean');
    }
  }

  if (hasOwn(body, 'retainedImageIds')) {
    let retainedImageIds = body.retainedImageIds;
    if (typeof retainedImageIds === 'string') {
      try {
        retainedImageIds = JSON.parse(retainedImageIds);
      } catch {
        retainedImageIds = null;
      }
    }
    if (
      !Array.isArray(retainedImageIds) ||
      retainedImageIds.length > 10 ||
      retainedImageIds.some(
        (id) => typeof id !== 'string' || !id.trim() || id.length > 255
      ) ||
      new Set(retainedImageIds).size !== retainedImageIds.length
    ) {
      addError(errors, 'retainedImageIds', 'must be a JSON array of unique image identifiers');
    } else {
      normalized.retainedImageIds = retainedImageIds;
    }
  }

  const hasLat = hasOwn(body, 'lat');
  const hasLng = hasOwn(body, 'lng');
  const latIsBlank = hasLat && isBlank(body.lat);
  const lngIsBlank = hasLng && isBlank(body.lng);
  if ((hasLat || hasLng) && !(latIsBlank && lngIsBlank)) {
    if (!hasLat || !hasLng || latIsBlank || lngIsBlank) {
      addError(errors, 'lat', 'latitude and longitude must be provided together');
      addError(errors, 'lng', 'latitude and longitude must be provided together');
    } else {
      const lat = parseNumber(body.lat);
      const lng = parseNumber(body.lng);
      if (lat === null || lat < -90 || lat > 90) {
        addError(errors, 'lat', 'must be a number between -90 and 90');
      }
      if (lng === null || lng < -180 || lng > 180) {
        addError(errors, 'lng', 'must be a number between -180 and 180');
      }
      if (lat !== null && lat >= -90 && lat <= 90) {
        normalized.lat = lat;
      }
      if (lng !== null && lng >= -180 && lng <= 180) {
        normalized.lng = lng;
      }
    }
  }

  if (mode === 'create' && (!req.files || req.files.length === 0)) {
    addError(errors, 'images', 'at least one image is required');
  }

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: 'Invalid listing input',
      errors,
    });
  }

  req.body = normalized;
  next();
};

export const validateListingCreate = validateListingInput('create');
export const validateListingUpdate = validateListingInput('update');

export const validateListingSearch = (req, res, next) => {
  const {
    lat: rawLat,
    lng: rawLng,
    radiusKm: rawRadius,
    page: rawPage,
    limit: rawLimit,
    sort: rawSort,
    currency: rawCurrency,
  } = req.query;
  const hasLat = rawLat !== undefined && rawLat !== '';
  const hasLng = rawLng !== undefined && rawLng !== '';
  const hasRadius = rawRadius !== undefined && rawRadius !== '';
  const errors = [];
  let currency;
  if (rawCurrency !== undefined) {
    if (typeof rawCurrency !== 'string' || !LISTING_CURRENCIES.has(rawCurrency.toLowerCase())) {
      addError(errors, 'currency', 'has an unsupported value');
    } else {
      currency = rawCurrency.toLowerCase();
    }
  }

  const parsePaginationValue = (value, fallback, field, maximum) => {
    if (value === undefined) {
      return fallback;
    }
    if (typeof value !== 'string' || !/^\d+$/.test(value)) {
      addError(errors, field, 'must be a positive whole number');
      return null;
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
      addError(errors, field, `must be between 1 and ${maximum}`);
      return null;
    }
    return parsed;
  };

  const page = parsePaginationValue(
    rawPage,
    DEFAULT_LISTING_PAGE,
    'page',
    MAX_LISTING_PAGE
  );
  const limit = parsePaginationValue(
    rawLimit,
    DEFAULT_LISTING_LIMIT,
    'limit',
    MAX_LISTING_LIMIT
  );
  const sort = rawSort === undefined ? 'newest' : rawSort;
  if (typeof sort !== 'string' || !LISTING_SORTS.has(sort)) {
    addError(errors, 'sort', 'has an unsupported value');
  }

  let geoSearch;
  if (hasLat || hasLng || hasRadius) {
    if (!hasLat || !hasLng) {
      addError(errors, 'lat', 'latitude and longitude must be provided together');
      addError(errors, 'lng', 'latitude and longitude must be provided together');
    }

    const lat = hasLat ? parseNumber(rawLat) : null;
    const lng = hasLng ? parseNumber(rawLng) : null;
    if (hasLat && (lat === null || lat < -90 || lat > 90)) {
      addError(errors, 'lat', 'must be a number between -90 and 90');
    }
    if (hasLng && (lng === null || lng < -180 || lng > 180)) {
      addError(errors, 'lng', 'must be a number between -180 and 180');
    }

    const radiusKm = hasRadius ? parseNumber(rawRadius) : 25;
    if (radiusKm === null || radiusKm <= 0 || radiusKm > 500) {
      addError(errors, 'radiusKm', 'must be greater than 0 and no more than 500 kilometers');
    }
    if (
      hasLat && hasLng &&
      lat !== null && lat >= -90 && lat <= 90 &&
      lng !== null && lng >= -180 && lng <= 180 &&
      radiusKm !== null && radiusKm > 0 && radiusKm <= 500
    ) {
      geoSearch = { latitude: lat, longitude: lng, radiusKm };
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({
      success: false,
      message: 'Invalid listing search',
      errors,
    });
  }

  req.listingGeoSearch = geoSearch;
  req.listingCurrency = currency;
  req.listingPagination = {
    page,
    limit,
    skip: (page - 1) * limit,
  };
  req.listingSort = sort === '-createdAt' ? 'newest'
    : sort === '-averageRating' ? 'rating_desc'
      : sort;
  next();
};
