const FILTER_KEYS = [
  'city',
  'propertyType',
  'minPrice',
  'maxPrice',
  'priceCurrency',
  'guests',
  'bedrooms',
  'bathrooms',
  'amenities',
  'minRating',
  'lat',
  'lng',
  'radiusKm',
];

export const DEFAULT_EXPLORE_LIMIT = 12;

export const parseAmenitiesFilter = (value) => {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || value === '') return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((amenity) => typeof amenity === 'string')) {
      return parsed;
    }
  } catch {
    return [value];
  }
  return [value];
};

export const readExploreQuery = (searchParams) => {
  const filters = Object.fromEntries(
    FILTER_KEYS.map((key) => [key, searchParams.get(key) || ''])
  );
  if ((filters.minPrice || filters.maxPrice) && !filters.priceCurrency) {
    filters.priceCurrency = 'usd';
  }
  const amenityValues = searchParams.getAll('amenities');
  filters.amenities = amenityValues.length > 1
    ? JSON.stringify(amenityValues)
    : amenityValues[0] || '';

  const requestedSort = searchParams.get('sort');
  return {
    filters,
    page: searchParams.get('page') || '1',
    sort: ({
      '-createdAt': 'newest',
      '-averageRating': 'rating_desc',
    })[requestedSort] || requestedSort || 'newest',
  };
};

export const buildListingApiParams = ({ filters, page, sort }) => {
  const params = { page, limit: DEFAULT_EXPLORE_LIMIT, sort };
  FILTER_KEYS.forEach((key) => {
    if (key !== 'amenities' && key !== 'priceCurrency' && filters[key] !== '') {
      params[key] = filters[key];
    }
  });
  if ((filters.minPrice || filters.maxPrice) && filters.priceCurrency) {
    params.currency = filters.priceCurrency;
  }
  const amenities = parseAmenitiesFilter(filters.amenities);
  if (amenities.length > 0) {
    params.amenities = amenities;
  }
  if (!filters.lat && !filters.lng) {
    delete params.lat;
    delete params.lng;
    delete params.radiusKm;
  }
  return params;
};

export const normalizeListingResponse = (data, requestedPage) => {
  const listings = Array.isArray(data?.listings) ? data.listings : [];
  return {
    listings,
    pagination: {
      currentPage: data?.currentPage ?? data?.page ?? Number(requestedPage),
      totalPages: data?.totalPages ?? data?.pages ?? 0,
      total: data?.total ?? 0,
      resultCount: data?.resultCount ?? listings.length,
    },
  };
};

export const fetchExploreListings = async (api, query, signal) => {
  const response = await api.get('/listings', {
    params: buildListingApiParams(query),
    signal,
  });
  return normalizeListingResponse(response.data, query.page);
};

export const updateExploreParams = (currentParams, { filters, page, sort }) => {
  const nextParams = new URLSearchParams(currentParams);
  if (filters) {
    FILTER_KEYS.forEach((key) => {
      const value = Array.isArray(filters[key]) ? JSON.stringify(filters[key]) : filters[key];
      if (value) {
        nextParams.set(key, value);
      } else {
        nextParams.delete(key);
      }
    });
    if (!filters.lat && !filters.lng) {
      nextParams.delete('lat');
      nextParams.delete('lng');
      nextParams.delete('radiusKm');
    }
    nextParams.delete('page');
  }
  if (sort !== undefined) {
    nextParams.set('sort', sort);
    nextParams.delete('page');
  }
  if (page !== undefined) {
    if (page > 1) {
      nextParams.set('page', String(page));
    } else {
      nextParams.delete('page');
    }
  }
  return nextParams;
};
