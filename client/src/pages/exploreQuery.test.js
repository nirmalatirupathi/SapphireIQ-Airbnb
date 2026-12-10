import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildListingApiParams,
  fetchExploreListings,
  normalizeListingResponse,
  parseAmenitiesFilter,
  readExploreQuery,
  updateExploreParams,
} from './exploreQuery.js';

test('builds a listing request with the active filters, page, and sort', () => {
  const query = readExploreQuery(new URLSearchParams(
    'city=Paris&minPrice=50&lat=48.8&lng=2.3&radiusKm=15&page=3&sort=price_asc'
  ));

  assert.deepEqual(buildListingApiParams(query), {
    page: '3',
    limit: 12,
    sort: 'price_asc',
    city: 'Paris',
    minPrice: '50',
    currency: 'usd',
    lat: '48.8',
    lng: '2.3',
    radiusKm: '15',
  });

  test('applies price bounds only to listings using the selected listing currency', () => {
    const query = readExploreQuery(new URLSearchParams(
      'minPrice=100&maxPrice=200&priceCurrency=eur'
    ));
    const params = buildListingApiParams(query);

    assert.equal(params.minPrice, '100');
    assert.equal(params.maxPrice, '200');
    assert.equal(params.currency, 'eur');
    assert.equal('priceCurrency' in params, false);
  });
});

test('omits a default radius when no coordinates are selected and normalizes legacy sorts', () => {
  const query = readExploreQuery(
    new URLSearchParams('city=Rome&radiusKm=25&sort=-averageRating')
  );
  const params = buildListingApiParams(query);

  assert.equal(query.sort, 'rating_desc');
  assert.equal(params.sort, 'rating_desc');
  assert.equal(params.city, 'Rome');
  assert.equal('radiusKm' in params, false);

  const updated = updateExploreParams(new URLSearchParams('radiusKm=25'), {
    filters: { city: 'Rome', lat: '', lng: '', radiusKm: '25' },
  });
  assert.equal(updated.has('radiusKm'), false);
});

test('encodes selected amenities as an API array and preserves them in the URL', () => {
  const query = readExploreQuery(new URLSearchParams(
    'amenities=%5B%22Wi-Fi%22%2C%22Pool%22%5D&page=2'
  ));
  const apiParams = buildListingApiParams(query);
  const nextParams = updateExploreParams(
    new URLSearchParams('amenities=%5B%22Wi-Fi%22%2C%22Pool%22%5D&page=2'),
    { page: 3 }
  );

  assert.deepEqual(parseAmenitiesFilter(query.filters.amenities), ['Wi-Fi', 'Pool']);
  assert.deepEqual(apiParams.amenities, ['Wi-Fi', 'Pool']);
  assert.equal(nextParams.get('amenities'), '["Wi-Fi","Pool"]');
  assert.equal(nextParams.get('page'), '3');
});

test('page navigation preserves all active filters and sort', () => {
  const current = new URLSearchParams(
    'city=Paris&propertyType=apartment&maxPrice=300&lat=48.8&lng=2.3&radiusKm=15&sort=rating_desc&page=1'
  );
  const next = updateExploreParams(current, { page: 2 });

  assert.equal(next.get('page'), '2');
  assert.equal(next.get('city'), 'Paris');
  assert.equal(next.get('propertyType'), 'apartment');
  assert.equal(next.get('maxPrice'), '300');
  assert.equal(next.get('lat'), '48.8');
  assert.equal(next.get('lng'), '2.3');
  assert.equal(next.get('radiusKm'), '15');
  assert.equal(next.get('sort'), 'rating_desc');
});

test('sort changes preserve filters and reset the active page', () => {
  const current = new URLSearchParams('city=Paris&guests=3&page=4&sort=newest');
  const next = updateExploreParams(current, { sort: 'price_desc' });

  assert.equal(next.get('city'), 'Paris');
  assert.equal(next.get('guests'), '3');
  assert.equal(next.get('sort'), 'price_desc');
  assert.equal(next.has('page'), false);
});

test('filter changes reset pagination and remove cleared filters', () => {
  const current = new URLSearchParams('city=Paris&propertyType=house&page=3');
  const next = updateExploreParams(current, {
    filters: { city: 'Rome', propertyType: '', minPrice: '100' },
  });

  assert.equal(next.get('city'), 'Rome');
  assert.equal(next.has('propertyType'), false);
  assert.equal(next.get('minPrice'), '100');
  assert.equal(next.has('page'), false);
});

test('normalizes empty listing results and pagination metadata', () => {
  assert.deepEqual(normalizeListingResponse({
    listings: [],
    total: 0,
    totalPages: 0,
    currentPage: 1,
    resultCount: 0,
  }, '1'), {
    listings: [],
    pagination: {
      currentPage: 1,
      totalPages: 0,
      total: 0,
      resultCount: 0,
    },
  });
});

test('uses the active query in the request and surfaces API failures to the caller', async () => {
  const apiError = new Error('network unavailable');
  const api = {
    get: async (path, config) => {
      assert.equal(path, '/listings');
      assert.deepEqual(config.params, {
        page: '2',
        limit: 12,
        sort: 'price_desc',
        city: 'Rome',
      });
      throw apiError;
    },
  };
  const query = readExploreQuery(new URLSearchParams('city=Rome&page=2&sort=price_desc'));

  await assert.rejects(fetchExploreListings(api, query), apiError);
});
